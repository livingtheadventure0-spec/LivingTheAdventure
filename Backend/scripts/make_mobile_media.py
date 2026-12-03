"""Make small, fast-loading copies of the hero videos and photos for phones.

For every hero it makes, next to the original in S3:
    <name>_m720.mp4   720p, silent, max 30 s, starts playing while it loads (~2-5 MB)
    <name>_small.jpg  1600 px JPEG of the hero photo (~150-300 KB)

Originals are never changed or deleted. The hero API picks up the copies by
name automatically (no database change), so nothing else needs to be done.

    python scripts/make_mobile_media.py            # make the files locally only
    python scripts/make_mobile_media.py --apply    # also upload them to S3

Needs ffmpeg on PATH, Pillow, and AWS_REGION / AWS_S3_BUCKET_NAME / AWS keys
in Backend/.env. Hero list is read from the public API (API_BASE to override).
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import urllib.request
from pathlib import Path
from urllib.parse import unquote, urlparse

VIDEO_SUFFIX = "_m720.mp4"
POSTER_SUFFIX = "_small.jpg"
MAX_SECONDS = 30
# Short side 720 px (landscape or portrait), never upscale.
SCALE = "scale='if(gt(iw,ih),-2,min(720,iw))':'if(gt(iw,ih),min(720,ih),-2)'"
CACHE_CONTROL = "public, max-age=31536000, immutable"


def variant_key(key: str, suffix: str) -> str:
    return f"{key.rsplit('.', 1)[0]}{suffix}"


def s3_key(url: str, bucket: str) -> str | None:
    parsed = urlparse(url)
    host = parsed.hostname or ""
    path = unquote(parsed.path.lstrip("/"))
    if host.startswith(f"{bucket}.s3."):
        return path or None
    if host.startswith("s3.") and path.startswith(f"{bucket}/"):
        return path[len(bucket) + 1:] or None
    return None


def make_video(source: Path, target: Path) -> None:
    subprocess.run(
        [
            "ffmpeg", "-v", "error", "-y", "-i", str(source),
            "-t", str(MAX_SECONDS),
            "-vf", SCALE,
            "-c:v", "libx264", "-preset", "slow", "-crf", "30",
            "-profile:v", "main", "-pix_fmt", "yuv420p",
            "-an",  # the hero plays muted, so no sound track to download
            "-movflags", "+faststart",
            str(target),
        ],
        check=True,
    )


def make_poster(source: Path, target: Path) -> None:
    from PIL import Image, ImageOps

    with Image.open(source) as image:
        # Turn phone photos the right way up; saving drops the rest of the
        # photo info (including GPS location).
        image = ImageOps.exif_transpose(image).convert("RGB")
        image.thumbnail((1600, 1600))
        image.save(target, "JPEG", quality=78, optimize=True, progressive=True)


def hero_media(api_base: str) -> list[tuple[str, str]]:
    """[(kind, canonical url)] for every hero's video and photo."""
    with urllib.request.urlopen(f"{api_base.rstrip('/')}/heroes/?limit=500", timeout=30) as response:
        heroes = json.load(response)
    media = []
    for hero in heroes:
        for kind, field in (("video", "video_url"), ("poster", "thumbnail_image_url")):
            url = hero.get(field)
            if url:
                media.append((kind, url.split("?", 1)[0]))
    return media


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--apply", action="store_true", help="upload the copies to S3")
    parser.add_argument("--work-dir", default="mobile-media-work", type=Path)
    parser.add_argument("--api-base", default=os.getenv("API_BASE", "https://living-the-adventure.vercel.app"))
    args = parser.parse_args()

    import boto3
    from botocore.exceptions import ClientError
    from dotenv import load_dotenv

    load_dotenv()
    bucket = os.environ["AWS_S3_BUCKET_NAME"]
    s3 = boto3.client("s3", region_name=os.environ["AWS_REGION"])
    args.work_dir.mkdir(parents=True, exist_ok=True)

    done = set()
    for kind, url in hero_media(args.api_base):
        key = s3_key(url, bucket)
        if not key or key in done:
            continue
        done.add(key)
        suffix = VIDEO_SUFFIX if kind == "video" else POSTER_SUFFIX
        new_key = variant_key(key, suffix)

        try:
            s3.head_object(Bucket=bucket, Key=new_key)
            print(f"{new_key}: already in S3, skipped")
            continue
        except ClientError:
            pass

        source = args.work_dir / key.replace("/", "__")
        target = args.work_dir / new_key.replace("/", "__")
        s3.download_file(bucket, key, str(source))
        (make_video if kind == "video" else make_poster)(source, target)
        before, after = source.stat().st_size, target.stat().st_size
        print(f"{key}: {before / 1e6:.1f} MB -> {new_key}: {after / 1e6:.2f} MB")
        source.unlink()

        if args.apply:
            s3.upload_file(
                str(target), bucket, new_key,
                ExtraArgs={
                    "ContentType": "video/mp4" if kind == "video" else "image/jpeg",
                    "CacheControl": CACHE_CONTROL,
                },
            )

    if args.apply:
        print("Uploaded. Once the backend with the phone-media update is live, the site uses these within 30 minutes.")
    else:
        print(f"Nothing uploaded. Check the files in {args.work_dir}, then rerun with --apply.")


if __name__ == "__main__":
    sys.exit(main())
