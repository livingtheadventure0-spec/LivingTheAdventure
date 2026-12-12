export const FILES = {
    pdf: { label: "PDF", ending: "pdf", type: "application/pdf", own: "brochure_url" },
    ppt: { label: "PPT", ending: "pptx", type: "application/vnd.openxmlformats-officedocument.presentationml.presentation", own: "presentation_url" },
};

export const fileName = (service, kind) => `${service.name.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || service.slug}-Living-The-Adventure.${FILES[kind].ending}`;

const made = new WeakMap(); // service -> { pdf, ppt }, so Share after Download is immediate

/** The service page as a PDF or PPT, made in the browser from what is on the page now. */
export function makeFile(service, kind) {
    const files = made.get(service) || {};
    made.set(service, files);
    files[kind] ||= build(service, kind).catch((error) => { delete files[kind]; throw error; });
    return files[kind];
}

async function build(service, kind) {
    const [{ makeDeck }, draw] = await Promise.all([
        import("./deck.js"),
        kind === "pdf" ? import("./pdf.js").then((m) => m.makePdf) : import("./ppt.js").then((m) => m.makePpt),
    ]);
    const blob = await draw(await makeDeck(service), `${service.name} | Living The Adventure`);
    return new Blob([blob], { type: FILES[kind].type });
}
