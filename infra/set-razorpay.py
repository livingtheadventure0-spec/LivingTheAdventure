"""Save the Razorpay key in AWS, after checking with Razorpay that it works.

    python3 infra/set-razorpay.py

Asks for the Key ID and Key Secret. The secret stays hidden, and is never printed.

    python3 infra/set-razorpay.py rzp_live_...

Uses that Key ID, and takes the secret you just copied. Empties the clipboard once it is saved.
"""
import base64
import getpass
import json
import subprocess
import sys
import tempfile
import time

AWS = ["--profile", "lta-main", "--region", "ap-south-1"]


def aws(*args):
    done = subprocess.run(["aws", *args, *AWS], capture_output=True, text=True)
    if done.returncode:
        sys.exit("AWS said no: " + done.stderr.strip()[-300:])
    return done.stdout.strip()


def works(key, secret):
    """Reads one payment from Razorpay. Changes nothing."""
    login = base64.b64encode(f"{key}:{secret}".encode()).decode()
    # curl reads the login from standard input, so it never shows in the list of running programs.
    done = subprocess.run(
        ["curl", "-s", "-m", "20", "-o", "/dev/null", "-w", "%{http_code}", "-K", "-",
         "https://api.razorpay.com/v1/payments?count=1"],
        input=f'header = "Authorization: Basic {login}"\n', capture_output=True, text=True)
    return done.stdout


def save(name, value):
    with tempfile.NamedTemporaryFile("w", suffix=".json") as f:
        json.dump({"Name": f"/lta/api/{name}", "Value": value, "Type": "SecureString", "Overwrite": True}, f)
        f.flush()
        aws("ssm", "put-parameter", "--cli-input-json", f"file://{f.name}")


if not aws("sts", "get-caller-identity", "--query", "Account", "--output", "text").endswith("5747"):
    sys.exit("Stopped: this is not the main AWS account.")
copied = len(sys.argv) > 1
key = (sys.argv[1] if copied else input("Key ID (starts with rzp_live_): ")).strip()
if not key.startswith("rzp_live_"):
    sys.exit("Stopped: that is not a live key. Nothing was changed.")
if copied:
    secret = subprocess.run(["pbpaste"], capture_output=True, text=True).stdout.strip()
    if not (secret.isascii() and secret.isalnum() and 16 <= len(secret) <= 64):
        sys.exit("Stopped: the last thing you copied is not a Key Secret. Copy the secret, then run this again. Nothing was changed.")
else:
    secret = getpass.getpass("Key Secret (stays hidden while you paste, then press Enter): ").strip()
answer = works(key, secret)
if answer != "200":
    sys.exit(f"Stopped: Razorpay did not accept this key and secret (answer {answer}). Nothing was changed.")
save("RAZORPAY_KEY_ID", key)
save("RAZORPAY_KEY_SECRET", secret)
if copied:
    subprocess.run(["pbcopy"], input="", text=True)
aws("lambda", "update-function-configuration", "--function-name", "lta-api", "--description",
    "The FastAPI backend (settings loaded " + time.strftime("%d %b %H:%M") + ")", "--query", "State", "--output", "text")
print("Done. Razorpay accepted the live key. It is saved in AWS and the website now uses it.")
