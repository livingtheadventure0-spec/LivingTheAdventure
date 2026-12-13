// index.html asks for the page's data and main photo at once, before the website's
// own code has downloaded (see the script there). These helpers hand over what it got.

/** The answer index.html already asked for: {promise, value}, or undefined. Used once per page load. */
export function firstAnswer(key) {
    const first = window.__first;
    return first?.key === key ? first : undefined;
}

/** The photo already on screen, while the visitor is still on the page they opened. */
export function firstPhoto() {
    const first = window.__first;
    return first?.photo && first.path === window.location.pathname ? first : null;
}
