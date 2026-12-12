// Draws the slides as a PDF. Loaded only when someone asks for the file.
import { createElement as h } from "react";
import { Document, Font, Image, Link, Page, pdf, Text, View } from "@react-pdf/renderer";
import bebas from "@fontsource/bebas-neue/files/bebas-neue-latin-400-normal.woff?url";
import notoRegular from "@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff?url";
import notoBold from "@fontsource/noto-sans/files/noto-sans-latin-700-normal.woff?url";
import { fit, HEIGHT, lineHeight, WIDTH } from "./deck.js";

Font.register({ family: "DeckHead", src: bebas });
Font.register({ family: "DeckBody", fonts: [{ src: notoRegular, fontWeight: 400 }, { src: notoBold, fontWeight: 700 }] });
Font.registerHyphenationCallback((word) => [word]);

// The fonts have Latin letters only.
const clean = (value) => value.replace(/₹\s*/g, "Rs ").replace(/[^\n\u0020-\u00FF\u2013\u2014\u2018-\u201D\u2022\u2026]/g, " ").replace(/ +/g, " ");

const at = (item) => ({ position: "absolute", left: item.x * 72, top: item.y * 72, width: item.w * 72, height: item.h * 72 });

function draw(item, key) {
    if (item.type === "box") return h(View, { key, style: { ...at(item), backgroundColor: item.fill } });
    if (item.type === "image") return h(Image, { key, src: item.data, style: at(item) });
    const { size, text } = fit({ ...item, text: clean(item.text) }, item.head ? "DeckHead" : "DeckBody");
    const style = { fontFamily: item.head ? "DeckHead" : "DeckBody", fontWeight: item.bold ? 700 : 400, fontSize: size, lineHeight: lineHeight(item), color: item.color, textAlign: item.align || "left", textDecoration: "none" };
    return h(View, { key, style: { ...at(item), justifyContent: item.valign === "bottom" ? "flex-end" : "flex-start" } },
        item.link ? h(Link, { src: item.link, style }, text) : h(Text, { style }, text));
}

export async function makePdf(slides, title) {
    // The browser needs the same fonts, to measure how large the text can be.
    const faces = [new FontFace("DeckHead", `url(${bebas})`), new FontFace("DeckBody", `url(${notoRegular})`, { weight: "400" }), new FontFace("DeckBody", `url(${notoBold})`, { weight: "700" })];
    await Promise.all(faces.map(async (face) => document.fonts.add(await face.load())));
    const pages = slides.map((slide, i) => h(Page, { key: i, size: [WIDTH * 72, HEIGHT * 72], style: { backgroundColor: slide.bg } }, slide.items.map(draw)));
    return pdf(h(Document, { title, author: "Living The Adventure" }, pages)).toBlob();
}
