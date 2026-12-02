from fastapi import Response


def public_cache(response: Response) -> None:
    """Let the CDN serve public listings for a minute, then refresh in background."""
    response.headers["Cache-Control"] = (
        "public, max-age=0, s-maxage=60, stale-while-revalidate=300"
    )
    # CORS headers differ per origin, so cached copies must too.
    response.headers["Vary"] = "Origin"
