"""Save a WebP copy of every event photo, at the same size, so pages load faster.

For each published event's cover, posters and gallery photos it makes, next to
the original in S3:
    <name>.webp   same width and height, WebP quality 90

Originals are never changed or deleted. Photos whose copy would not be at least
20 % smaller are skipped (the site keeps using the original for those).

    python scripts/make_webp_media.py                    # sizes only, nothing uploaded
    python scripts/make_webp_media.py --keep-files       # also keep the files to look at
    python scripts/make_webp_media.py --cards-only       # covers and posters first (skip gallery)
    python scripts/make_webp_media.py --apply            # upload the copies to S3
    (with --keep-files, a later run reuses the files already converted)

Needs Pillow and AWS_REGION / AWS_S3_BUCKET_NAME / AWS keys in Backend/.env.
The event list is read from the public API (API_BASE to override).
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from upload.webp import CACHE_CONTROL, to_webp, wants_webp, webp_key  # noqa: E402
from scripts.make_mobile_media import s3_key  # noqa: E402

PHOTO_FIELDS = ("cover_image_url", "poster_horizontal_1_url", "poster_horizontal_2_url", "poster_vertical_3_url")


def event_photos(api_base: str, cards_only: bool = False) -> list[tuple[int, str]]:
    """[(event id, plain S3 url)] for every photo of every published event."""
    with urllib.request.urlopen(f"{api_base.rstrip('/')}/events/?skip=0&limit=500", timeout=60) as response:
        events = json.load(response)
    photos = []
    for event in events:
        urls = [event.get(field) for field in PHOTO_FIELDS]
        if not cards_only:
            urls += list(event.get("gallery_image_urls") or [])
        for url in urls:
            if url and url != "None":
                photos.append((event.get("id"), str(url).split("?", 1)[0]))
    return photos


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--apply", action="store_true", help="upload the copies to S3")
    parser.add_argument("--cards-only", action="store_true", help="only covers and posters, not gallery photos")
    parser.add_argument("--keep-files", action="store_true", help="keep originals and copies in --work-dir")
    parser.add_argument("--work-dir", default="webp-media-work", type=Path)
    parser.add_argument("--api-base", default=os.getenv("API_BASE", "https://living-the-adventure.vercel.app"))
    args = parser.parse_args()

    import boto3
    from botocore.config import Config
    from botocore.exceptions import BotoCoreError, ClientError
    from dotenv import load_dotenv

    load_dotenv()
    bucket = os.environ["AWS_S3_BUCKET_NAME"]
    s3 = boto3.client(
        "s3", region_name=os.environ["AWS_REGION"],
        config=Config(read_timeout=180, connect_timeout=30, retries={"max_attempts": 5, "mode": "standard"}),
    )
    if args.keep_files:
        args.work_dir.mkdir(parents=True, exist_ok=True)

    done: set[str] = set()
    total_before = total_after = 0
    print(f"{'event':>5}  {'photo':<52} {'original':>10} {'webp':>10} {'saved':>6}")
    for event_id, url in event_photos(args.api_base, args.cards_only):
        key = s3_key(url, bucket)
        if not key or key in done or not wants_webp(key):
            continue
        done.add(key)
        new_key = webp_key(key)

        try:
            s3.head_object(Bucket=bucket, Key=new_key)
            print(f"{event_id:>5}  {key:<52} already has a WebP copy")
            continue
        except ClientError:
            pass
        print(f"{event_id:>5}  {key:<52} working...", flush=True)

        kept_original = args.work_dir / key.replace("/", "__")
        kept_copy = args.work_dir / new_key.replace("/", "__")
        if args.keep_files and kept_original.exists() and kept_copy.exists():
            # Converted in an earlier run: reuse it instead of downloading again.
            original, copy = kept_original.read_bytes(), kept_copy.read_bytes()
            before, after = len(original), len(copy)
            total_before += before
            total_after += after
            print(f"{event_id:>5}  {key:<52} {before / 1024:>8.0f}KB {after / 1024:>8.0f}KB {100 - after * 100 / before:>5.0f}% (saved earlier)")
            if args.apply:
                s3.put_object(Bucket=bucket, Key=new_key, Body=copy, ContentType="image/webp", CacheControl=CACHE_CONTROL)
            continue
        try:
            original = s3.get_object(Bucket=bucket, Key=key)["Body"].read()
        except (BotoCoreError, ClientError) as exc:  # a slow or missing file should not stop the rest
            print(f"{event_id:>5}  {key:<52} could not download, try again later: {exc}")
            continue
        try:
            copy = to_webp(original)
        except Exception as exc:  # a broken file should not stop the rest
            print(f"{event_id:>5}  {key:<52} could not convert: {exc}")
            continue

        before = len(original)
        if copy is None:
            print(f"{event_id:>5}  {key:<52} {before / 1024:>8.0f}KB {'-':>10} skipped (under 20 % smaller)")
            continue
        after = len(copy)
        total_before += before
        total_after += after
        print(f"{event_id:>5}  {key:<52} {before / 1024:>8.0f}KB {after / 1024:>8.0f}KB {100 - after * 100 / before:>5.0f}%")

        if args.keep_files:
            kept_original.write_bytes(original)
            kept_copy.write_bytes(copy)
        if args.apply:
            s3.put_object(Bucket=bucket, Key=new_key, Body=copy, ContentType="image/webp", CacheControl=CACHE_CONTROL)

    if total_before:
        print(f"\nConverted photos: {total_before / 1e6:.1f} MB -> {total_after / 1e6:.1f} MB "
              f"({100 - total_after * 100 / total_before:.0f}% smaller)")
    print("Uploaded to S3." if args.apply else "Nothing uploaded. Rerun with --apply to upload the copies.")


if __name__ == "__main__":
    sys.exit(main())
