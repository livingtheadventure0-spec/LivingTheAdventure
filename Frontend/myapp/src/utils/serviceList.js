// Ticks and crosses typed into the text by hand ("✓ Hotel stay"); the page draws its own.
const TYPED_MARK = /[✓✔☑✅✕✖✗✘☒❌⨯]\uFE0F?/u;

/** What's included / not included, one clean line each. Two items typed in one line become two. */
export function serviceList(items) {
    return (Array.isArray(items) ? items : [])
        .flatMap((item) => (typeof item === "string" ? item.split(TYPED_MARK) : []))
        .map((item) => item.trim())
        .filter(Boolean);
}
