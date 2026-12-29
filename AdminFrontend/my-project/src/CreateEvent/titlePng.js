/**
 * Get a name picture (PNG) ready for the website: the empty see-through edges are
 * cut off, so the chosen size and place are those of the letters themselves.
 * Refuses pictures with a solid background, which would show as a box on the poster.
 */
const MAX_WIDTH = 1600;
const MAX_PIXELS = 16_777_216;
const VISIBLE = 12; // of 255; fainter dots are leftovers, not letters
const GOOD_WIDTH = 500;

const toBlob = (canvas, type) => new Promise((resolve) => canvas.toBlob(resolve, type, 0.92));

export async function titlePng(file) {
    if (!["image/png", "image/webp"].includes(file.type)) throw new Error("Choose a PNG picture with a see-through (transparent) background.");
    let picture;
    try {
        picture = await createImageBitmap(file);
    } catch {
        throw new Error("This picture could not be opened. Export it again as PNG.");
    }
    const { width, height } = picture;
    if (width * height > MAX_PIXELS) throw new Error("This picture is too large. Export it about 2000 pixels wide.");

    const canvas = document.createElement("canvas");
    Object.assign(canvas, { width, height });
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context.drawImage(picture, 0, 0);
    const { data } = context.getImageData(0, 0, width, height);

    let [left, top, right, bottom, seeThrough] = [width, height, -1, -1, 0];
    for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
            if (data[(y * width + x) * 4 + 3] < VISIBLE) { seeThrough += 1; continue; }
            if (x < left) left = x;
            if (x > right) right = x;
            if (y < top) top = y;
            if (y > bottom) bottom = y;
        }
    }
    if (right < 0) throw new Error("This picture is empty.");
    if (seeThrough < width * height * 0.02) {
        throw new Error("This picture has a solid background, so it would show as a box. In Canva: Share → Download → PNG → tick “Transparent background”.");
    }

    const [w, h] = [right - left + 1, bottom - top + 1];
    const scale = Math.min(1, MAX_WIDTH / w);
    const out = document.createElement("canvas");
    Object.assign(out, { width: Math.round(w * scale), height: Math.max(1, Math.round(h * scale)) });
    const draw = out.getContext("2d");
    draw.imageSmoothingQuality = "high";
    draw.drawImage(picture, left, top, w, h, 0, 0, out.width, out.height);
    picture.close?.();

    // Safari makes a PNG when asked for WebP; both keep the see-through background.
    const blob = await toBlob(out, "image/webp");
    if (!blob) throw new Error("This picture could not be prepared. Try another browser.");
    const ending = blob.type === "image/webp" ? "webp" : "png";
    return {
        file: new File([blob], `${file.name.replace(/\.[^.]+$/, "") || "name"}.${ending}`, { type: blob.type }),
        converted: false,
        note: w < GOOD_WIDTH ? `The letters are only ${w} pixels wide and may look soft on big screens. 1000 or more is best.` : "",
    };
}
