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


# Reading the AWS keys through a new boto3 Session takes ~5 ms; keep them for a while.
_CREDENTIALS_TTL_SECONDS = 10 * 60
_credentials: dict = {"at": 0.0, "value": None}
# A signed link never changes inside its time window, so each is made once.
_signed: dict = {}


def _frozen_credentials():
    now = time.time()
    if _credentials["value"] is None or now - _credentials["at"] > _CREDENTIALS_TTL_SECONDS:
        _credentials.update(at=now, value=boto3.Session().get_credentials().get_frozen_credentials())
    return _credentials["value"]


def stable_read_url(key: str, expires_in: int) -> str:
    """Signed read URL that is the same for every request in a time window."""
    region = _region()
    window = MEDIA_URL_WINDOW_SECONDS
    signed_at = int(time.time()) // window * window
    expires = min(max(expires_in, MEDIA_URL_MIN_EXPIRY_SECONDS), 604800)
    credentials = _frozen_credentials()
    memo_key = (key, region, signed_at, expires, credentials.access_key)
    cached = _signed.get(memo_key)
    if cached:
        return cached
    if len(_signed) > 20000 or any(k[2] != signed_at for k in list(_signed)[:1]):
        _signed.clear()  # a new window started (or too many): old links are not reused
    request = AWSRequest(
        method="GET",
        url=(
            f"https://{bucket()}.s3.{region}.amazonaws.com/{quote(key, safe='/~')}"
            f"?response-cache-control={quote(f'private, max-age={window}', safe='')}"
        ),
    )
    _FixedTimeQueryAuth(credentials, region, expires, signed_at).add_auth(request)
    _signed[memo_key] = request.url
    return request.url


def _known_buckets() -> list[tuple[str, str]]:
    """(bucket, region) pairs whose links we can serve: the current bucket first,
    then any earlier buckets listed in AWS_S3_LEGACY_BUCKETS ("name:region,...").

    Files were copied unchanged from earlier buckets, so a link saved in the
    database with an old bucket address is served from the current bucket.
    """
    pairs = [(_bucket_name(), _region())]
    for item in os.getenv("AWS_S3_LEGACY_BUCKETS", "").split(","):
        name, _, region = item.strip().partition(":")
        if name and region:
            pairs.append((name.strip(), region.strip()))
    return pairs


def key_from_url(value: str | None) -> str | None:
    """The file name (S3 key) behind a stored bucket link, or None for other links."""
    if not value:
        return None
    from urllib.parse import unquote, urlparse

    parsed = urlparse(str(value).split("?", 1)[0])
    host = parsed.hostname or ""
    path = unquote(parsed.path.lstrip("/"))
    # The admin form gets media links with our CloudFront address and saves them back.
    if host and host == urlparse(media_cdn_url()).hostname:
        return path or None
    for name, region in _known_buckets():
        if host in (f"{name}.s3.{region}.amazonaws.com", f"{name}.s3.amazonaws.com"):
            return path or None
        if host == f"s3.{region}.amazonaws.com" and path.startswith(f"{name}/"):
            return path[len(name) + 1:] or None
    return None


def private_media_url(value: str | None, expires_in: int = 3300) -> str | None:
    """Return a browser-cacheable read URL for a file in our private bucket.

    Non-S3 URLs are preserved. Stored database values remain canonical URLs;
    only API response values are rewritten.
    """
    if not value:
        return value

    key = key_from_url(value)
    if not key:
        return str(value)

    cdn = media_cdn_url()
    if cdn:
        # CloudFront reads the private bucket for us; the link never changes.
        return f"{cdn}/{quote(key, safe='/~')}"

    return stable_read_url(key, expires_in)


def media_cdn_url() -> str:
    """CloudFront address for website media (e.g. https://d123.cloudfront.net), or "".

    When set, media links point at CloudFront (served from a city near the
    visitor) instead of signed links straight to the bucket.
    """
    value = os.getenv("MEDIA_CDN_URL", "").strip().rstrip("/")
    if value and "://" not in value:
        value = f"https://{value}"
    return value
