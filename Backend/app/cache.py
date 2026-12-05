from fastapi import Response

# How long the CDN treats a public listing as fresh, and how long after that it
# may still hand out the saved copy instantly while it fetches a new one.
#
# The stale window must stay shorter than how long photo links stay valid:
# upload/s3.py signs links in 6-hour windows that last at least 12 hours, so
# every link is good for 6+ hours after its window ends. 5 hours is safe.
FRESH_SECONDS = 5 * 60
STALE_SECONDS = 5 * 60 * 60


def public_cache(response: Response) -> None:
    """Let the CDN serve public listings instantly, refreshing them in the background.

    With few visitors a day, a short cache meant most first visits waited for the
    server to start (3+ seconds). A visitor now gets the saved copy at once.
    Admin pages add a ?_=time parameter, so admins always see their edits live.
    """
    response.headers["Cache-Control"] = (
        f"public, max-age=0, s-maxage={FRESH_SECONDS}, "
        f"stale-while-revalidate={STALE_SECONDS}"
    )
    # CORS headers differ per origin, so cached copies must too.
    response.headers["Vary"] = "Origin"
