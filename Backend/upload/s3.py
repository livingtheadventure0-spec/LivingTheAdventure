"""Server-side helpers for S3 uploads and reads."""

import os
import time
from datetime import datetime, timezone
from urllib.parse import quote

import boto3
from botocore.auth import S3SigV4QueryAuth
from botocore.awsrequest import AWSRequest
from botocore.config import Config

# Media URLs stay identical for this long, so browsers can reuse their cache.
MEDIA_URL_WINDOW_SECONDS = 6 * 60 * 60
# A URL issued at the end of a window must still be valid for a full window.
MEDIA_URL_MIN_EXPIRY_SECONDS = 2 * MEDIA_URL_WINDOW_SECONDS


def _region() -> str:
    return os.environ["AWS_REGION"]


def _bucket_name() -> str:
    return os.environ["AWS_S3_BUCKET_NAME"]


def client():
    """Create an S3 client pinned to the bucket's regional endpoint.

    Using the regional endpoint avoids S3's 307 redirect from the global
    bucket hostname, which can break browser uploads using presigned URLs.
    """
    region = _region()
    return boto3.client(
        "s3",
        region_name=region,
        endpoint_url=f"https://s3.{region}.amazonaws.com",
        config=Config(
            signature_version="s3v4",
            s3={"addressing_style": "virtual"},
        ),
    )


def bucket() -> str:
    return _bucket_name()


def public_url(key: str) -> str:
    """Return a stable public/CDN URL for an asset."""
    base_url = os.getenv("AWS_S3_PUBLIC_BASE_URL")
    if base_url:
        return f"{base_url.rstrip('/')}/{quote(key, safe='/')}"

    return (
        f"https://{_bucket_name()}.s3.{_region()}.amazonaws.com/"
        f"{quote(key, safe='/')}"
    )


def read_url(key: str, expires_in: int = 3600) -> str:
    """Generate a temporary signed URL for reading a private object."""
    return client().generate_presigned_url(
        "get_object",
        Params={"Bucket": bucket(), "Key": key},
        ExpiresIn=expires_in,
    )


class _FixedTimeQueryAuth(S3SigV4QueryAuth):
    """SigV4 query signing with a caller-chosen signing time."""

    def __init__(self, credentials, region: str, expires: int, signed_at: int):
        super().__init__(credentials, "s3", region, expires=expires)
        self._timestamp = datetime.fromtimestamp(signed_at, timezone.utc).strftime(
            "%Y%m%dT%H%M%SZ"
        )

    def add_auth(self, request):
        request.context["timestamp"] = self._timestamp
        self._modify_request_before_signing(request)
        canonical_request = self.canonical_request(request)
        string_to_sign = self.string_to_sign(request, canonical_request)
        signature = self.signature(string_to_sign, request)
        self._inject_signature_to_request(request, signature)


def stable_read_url(key: str, expires_in: int) -> str:
    """Signed read URL that is the same for every request in a time window."""
    region = _region()
    window = MEDIA_URL_WINDOW_SECONDS
    signed_at = int(time.time()) // window * window
    expires = min(max(expires_in, MEDIA_URL_MIN_EXPIRY_SECONDS), 604800)
    request = AWSRequest(
        method="GET",
        url=(
            f"https://{bucket()}.s3.{region}.amazonaws.com/{quote(key, safe='/~')}"
            f"?response-cache-control={quote(f'private, max-age={window}', safe='')}"
        ),
    )
    credentials = boto3.Session().get_credentials().get_frozen_credentials()
    _FixedTimeQueryAuth(credentials, region, expires, signed_at).add_auth(request)
    return request.url


def private_media_url(value: str | None, expires_in: int = 3300) -> str | None:
    """Return a temporary, browser-cacheable read URL for this private S3 bucket.

    Non-S3 URLs are preserved. Stored database values remain canonical URLs;
    only API response values are signed.
    """
    if not value:
        return value

    from urllib.parse import unquote, urlparse

    parsed = urlparse(str(value))
    bucket_name = _bucket_name()
    region = _region()
    allowed_hosts = {
        f"{bucket_name}.s3.{region}.amazonaws.com",
        f"{bucket_name}.s3.amazonaws.com",
        f"s3.{region}.amazonaws.com",
    }

    if parsed.hostname not in allowed_hosts:
        return str(value)

    path = unquote(parsed.path.lstrip("/"))
    if parsed.hostname == f"s3.{region}.amazonaws.com":
        parts = path.split("/", 1)
        if len(parts) != 2 or parts[0] != bucket_name:
            return str(value)
        key = parts[1]
    else:
        key = path

    if not key:
        return str(value)

    return stable_read_url(key, expires_in)
