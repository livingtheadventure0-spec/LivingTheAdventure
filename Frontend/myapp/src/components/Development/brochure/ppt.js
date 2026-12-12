// Draws the slides as a PowerPoint file. Loaded only when someone asks for the file.
import PptxGenJS from "pptxgenjs";
import { fit, HEIGHT, lineHeight, WIDTH } from "./deck.js";

// Fonts that Windows and Mac already have, so the slides look right everywhere.
const HEAD = "Impact";
const BODY = "Arial";
const hex = (color) => color.slice(1);

export async function makePpt(slides, title) {
    const file = new PptxGenJS();
    file.defineLayout({ name: "WIDE", width: WIDTH, height: HEIGHT });
    file.layout = "WIDE";
    file.title = title;
    file.author = "Living The Adventure";
    file.company = "Living The Adventure";
    for (const { bg, items } of slides) {
        const slide = file.addSlide();
        slide.background = { color: hex(bg) };
        for (const item of items) {
            const place = { x: item.x, y: item.y, w: item.w, h: item.h };
            if (item.type === "box") slide.addShape("rect", { ...place, fill: { color: hex(item.fill) } });
            else if (item.type === "image") slide.addImage({ ...place, data: item.data });
            else {
                // Impact is wider than the website's heading letters, so headings start a little smaller.
                const { size, text } = fit(item.head ? { ...item, size: Math.round(item.size * 0.8) } : item, item.head ? HEAD : BODY);
                slide.addText(text, {
                    ...place, margin: 0, fontFace: item.head ? HEAD : BODY, fontSize: size, bold: Boolean(item.bold), color: hex(item.color),
                    align: item.align || "left", valign: item.valign || "top", lineSpacingMultiple: item.head ? 0.9 : lineHeight(item) / 1.15,
                    ...(item.link ? { hyperlink: { url: item.link } } : {}),
                });
            }
        }
    }
    return file.write({ outputType: "blob" });
}
