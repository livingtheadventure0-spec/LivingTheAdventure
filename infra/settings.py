"""Save the backend's settings, encrypted, in AWS Parameter Store. Prints names, never values.

    python3 infra/settings.py <file.env> [another.env ...]          show what would be saved
    python3 infra/settings.py <file.env> [another.env ...] --save   save it

Where a name is in several files, the first file that has a value wins.
"""
import json
import os
import re
import secrets
import subprocess
import sys
import tempfile

# Lambda or the stack sets these itself, or nothing uses them any more.
SKIP = re.compile(r"^(AWS_|VERCEL|TURBO_|NX_|SUPABASE_|DB_|RDS_|ORIGIN_SECRET$|HOST_NAME$|PORT$|USERNAME$|PASSWORD$|DATABASE$|MEDIA_CDN_URL$|WEBSITE_HTML_URL$)")
KEEP = {"AWS_S3_LEGACY_BUCKETS"}
NEEDED = ["DATABASE_URL", "FIREBASE_CREDENTIALS_BASE64", "ADMIN_SECRET_KEY", "ADMIN_ALGORITHM",
          "ADMIN_ACCESS_TOKEN_EXPIRE_HOURS", "RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET"]
# Photo links saved in the database may still name these older buckets.
OLD_BUCKETS = ["lta-media-mumbai:ap-south-1", "amzn-lta-bucket:ap-southeast-2"]


def read(path):
    out = {}
    for line in open(path, encoding="utf-8"):
        m = re.match(r"^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$", line)
        if m:
            value = m[2]
            if len(value) > 1 and value[0] == value[-1] and value[0] in "\"'":
                value = value[1:-1]
            out[m[1]] = value
    return out


def main():
    files = [a for a in sys.argv[1:] if not a.startswith("--")]
    settings, source = {}, {}
    for path in files:
        for name, value in read(path).items():
            if value and name not in settings and (name in KEEP or not SKIP.match(name)):
                settings[name], source[name] = value, os.path.basename(path)
    if "CRON_SECRET" not in settings:
        settings["CRON_SECRET"], source["CRON_SECRET"] = secrets.token_hex(32), "(new, made now)"
    buckets = [b.strip() for b in settings.get("AWS_S3_LEGACY_BUCKETS", "").split(",") if b.strip()]
    settings["AWS_S3_LEGACY_BUCKETS"] = ",".join(dict.fromkeys(OLD_BUCKETS + buckets))
    source.setdefault("AWS_S3_LEGACY_BUCKETS", "(infra/settings.py)")
    for name in sorted(settings):
        print(f"  {name:34} from {source[name]}")
    missing = [name for name in NEEDED if name not in settings]
    if missing:
        print("MISSING:", ", ".join(missing))
    host = re.search(r"@([^:/?]+)", settings.get("DATABASE_URL", ""))
    print("Database:", host[1] if host else "none")
    if "--save" not in sys.argv:
        return print("Nothing saved. Add --save to save.")
    if missing:
        sys.exit("Not saved: fill in the missing settings first.")
    for name, value in settings.items():
        # Sent in a private file, deleted at once, so values never show in the list of running programs.
        body = {"Name": f"/lta/api/{name}", "Value": value, "Type": "SecureString", "Overwrite": True,
                "Tier": "Advanced" if len(value.encode()) > 4096 else "Standard"}
        with tempfile.NamedTemporaryFile("w", suffix=".json") as f:
            json.dump(body, f)
            f.flush()
            done = subprocess.run(["aws", "ssm", "put-parameter", "--cli-input-json", f"file://{f.name}"],
                                  text=True, capture_output=True)
        if done.returncode:
            sys.exit(f"Could not save {name}: {done.stderr.strip()[:300]}")
    print(f"Saved {len(settings)} settings.")


main()
