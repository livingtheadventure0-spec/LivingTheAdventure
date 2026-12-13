const SITE = "https://www.livingtheadventure.in";

/** Tells search engines the one main address of the page that is open. */
export function setCanonical(path) {
    let link = document.querySelector('link[rel="canonical"]');
    if (!link) {
        link = document.createElement("link");
        link.rel = "canonical";
        document.head.appendChild(link);
    }
    link.href = `${SITE}${path}`;
}
