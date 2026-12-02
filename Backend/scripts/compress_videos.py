"""Make 1080p web copies of the videos in S3. Originals are never changed.

    python scripts/compress_videos.py            # compress locally, upload nothing
    python scripts/compress_videos.py --apply    # also upload the copies

Needs ffmpeg on PATH and the usual AWS_* variables (read from Backend/.env).
The site keeps using the originals until you run the generated switch.sql.
"""

import argparse
import os
import subprocess
from pathlib import Path

FOLDERS = ("promo_video/", "hero/")
SUFFIX = "_1080"
COLUMNS = (("events", "promo_video_url"), ("heroes", "video_url"))
# Cap the short side at 1080 (works for landscape and portrait), never upscale.
SCALE = "scale='if(gt(iw,ih),-2,min(1080,iw))':'if(gt(iw,ih),min(1080,ih),-2)'"


def compress(source: Path, target: Path) -> None:
    subprocess.run(
        [
            "ffmpeg", "-v", "error", "-y", "-i", str(source),
            "-vf", SCALE,
            "-c:v", "libx264", "-preset", "slow", "-crf", "30", "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-b:a", "96k",
            "-movflags", "+faststart",
            str(target),
        ],
        check=True,
    )


def copy_key(key: str) -> str:
    return f"{key.rsplit('.', 1)[0]}{SUFFIX}.mp4"


def switch_sql(pairs: list[tuple[str, str]], reverse: bool = False) -> str:
    lines = ["BEGIN;"]
    for old, new in pairs:
        if reverse:
            old, new = new, old
        for table, column in COLUMNS:
            lines.append(
                f"UPDATE {table} SET {column} = replace({column}, '/{old}', '/{new}') "
                f"WHERE {column} LIKE '%/{old.replace('_', chr(92) + '_')}%';"
            )
    return "\n".join(lines + ["COMMIT;"]) + "\n"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--apply", action="store_true", help="upload the copies to S3")
    parser.add_argument("--work-dir", default="video-work", type=Path)
    args = parser.parse_args()

    import boto3
    from dotenv import load_dotenv

    load_dotenv()
    bucket = os.environ["AWS_S3_BUCKET_NAME"]
    s3 = boto3.client("s3", region_name=os.environ["AWS_REGION"])
    args.work_dir.mkdir(parents=True, exist_ok=True)

    sizes = {}
    for prefix in FOLDERS:
        for page in s3.get_paginator("list_objects_v2").paginate(Bucket=bucket, Prefix=prefix):
            for item in page.get("Contents", []):
                sizes[item["Key"]] = item["Size"]

    pairs = []
    for key, size in sizes.items():
        stem, _, extension = key.rpartition(".")
        if extension.lower() not in ("mp4", "webm") or stem.endswith(SUFFIX):
            continue
        new_key = copy_key(key)
        if new_key in sizes:  # copied on an earlier run
            pairs.append((key, new_key))
            continue

        source = args.work_dir / key.replace("/", "__")
        target = args.work_dir / new_key.replace("/", "__")
        s3.download_file(bucket, key, str(source))
        compress(source, target)
        new_size = target.stat().st_size
        worthwhile = new_size < size * 0.8
        print(f"{key}: {size / 1e6:.1f} MB -> {new_size / 1e6:.1f} MB"
              + ("" if worthwhile else " (kept original, saving too small)"))
        source.unlink()

        if worthwhile and args.apply:
            s3.upload_file(str(target), bucket, new_key,
                           ExtraArgs={"ContentType": "video/mp4"})
            pairs.append((key, new_key))

    if args.apply and pairs:
        (args.work_dir / "switch.sql").write_text(switch_sql(pairs))
        (args.work_dir / "revert.sql").write_text(switch_sql(pairs, reverse=True))
        print(f"{len(pairs)} copies in S3. Review {args.work_dir / 'switch.sql'} before running it.")
    elif not args.apply:
        print(f"Nothing uploaded. Check the files in {args.work_dir}, then rerun with --apply.")


if __name__ == "__main__":
    main()
