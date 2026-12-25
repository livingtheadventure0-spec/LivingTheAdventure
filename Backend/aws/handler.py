"""Where AWS Lambda starts the API.

Two kinds of call arrive here:
- web requests from CloudFront, for /api/... on the website and the admin
- timed jobs and the once-per-deploy database set-up, sent as {"job": "..."}
"""

import hmac
import json
import logging
import os

import boto3

logging.getLogger().setLevel(logging.INFO)
logger = logging.getLogger(__name__)

# Settings (database address, keys...) are kept encrypted in AWS Parameter Store,
# because Lambda's own settings are limited to 4 KB in total.
SETTINGS_PATH = os.environ.get("SETTINGS_PATH", "/lta/api/")


def _load_settings() -> None:
    pages = boto3.client("ssm").get_paginator("get_parameters_by_path").paginate(
        Path=SETTINGS_PATH, WithDecryption=True)
    for page in pages:
        for item in page["Parameters"]:
            os.environ.setdefault(item["Name"].rsplit("/", 1)[-1], item["Value"])


_load_settings()
os.environ.setdefault("SKIP_STARTUP_UPGRADES", "1")
os.environ.setdefault("DB_POOL_SIZE", "1")
os.environ.setdefault("DB_MAX_OVERFLOW", "2")

from mangum import Mangum  # noqa: E402 - the settings must be loaded first

from app.main import app  # noqa: E402

_web = Mangum(app, lifespan="off", api_gateway_base_path="/api")

# name -> the API address the timer calls
JOBS = {
    "review-requests": "/review-requests/cron",
    "sync-states": "/events/cron/sync-states",
    "finish-booking": "/finish-booking/run",
}


def _run_job(name: str, context) -> dict:
    if name == "upgrade":
        from app.upgrade import run_upgrades
        return run_upgrades()
    if name == "settle-payments":
        from database.database import SessionLocal
        from payment.service.settle import settle
        with SessionLocal() as db:
            result = settle(db)
        logger.info("Job %s: %s", name, result)
        return result
    path = JOBS[name]
    response = _web({
        "version": "2.0",
        "rawPath": path,
        "rawQueryString": "",
        "headers": {
            "host": "timer.internal",
            "user-agent": "vercel-cron (aws scheduler)",  # accepted when no CRON_SECRET is set
            "authorization": f"Bearer {os.environ.get('CRON_SECRET', '')}",
        },
        "requestContext": {"http": {"method": "GET", "path": path, "sourceIp": "127.0.0.1"}},
        "isBase64Encoded": False,
    }, context)
    logger.info("Job %s: %s %s", name, response["statusCode"], response["body"][:500])
    if response["statusCode"] >= 400:
        raise RuntimeError(f"Job {name} failed with status {response['statusCode']}")
    return json.loads(response["body"])


def handler(event, context):
    # Web visitors can't send this: their calls always arrive wrapped with "requestContext".
    if "job" in event and "requestContext" not in event:
        return _run_job(event["job"], context)

    headers = event.get("headers") or {}
    # CloudFront adds this secret, so nobody can call the API around it.
    secret = os.environ.get("ORIGIN_SECRET", "")
    if not secret or not hmac.compare_digest(headers.get("x-origin-secret", ""), secret):
        return {"statusCode": 403, "headers": {"content-type": "application/json"},
                "body": '{"detail":"Not allowed."}'}

    # infra/web-router.js writes the visitor's real address here; the usual
    # x-forwarded-for could be made up by the visitor.
    visitor = headers.pop("x-viewer-ip", "")
    if visitor:
        headers["x-forwarded-for"] = visitor
    # Lambda drops the "/" at the end of the path here, but keeps it in rawPath.
    # Without this, /api/events/ would be redirected to itself, at Lambda's own address.
    event["requestContext"]["http"]["path"] = event["rawPath"]
    response = _web(event, context)
    # Any other redirect the API makes itself must stay on the website's address, under /api.
    location = (response.get("headers") or {}).get("location", "")
    own = f"https://{headers.get('host', '')}/"
    if location.startswith(own):
        response["headers"]["location"] = "/api/" + location[len(own):]
    return response
