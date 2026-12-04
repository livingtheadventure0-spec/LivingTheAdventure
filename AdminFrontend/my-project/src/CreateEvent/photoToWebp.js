/**
 * Turn an event photo into a lighter WebP file in the browser, before upload.
 *
 * - Same width and height as the original (never resized).
 * - Quality 90, the same setting the owner approved for the website copies.
 * - Phone photos are turned the right way up; transparent PNGs stay transparent.
 * - GIFs (may be animated) and files that are already WebP are left alone.
 * - If the browser cannot make a WebP, or it would not be at least 20 % smaller,
 *   the original file is uploaded instead (the server then makes a copy itself).
 */

// Folders whose photos are shown on the website and are worth converting.
export const WEBP_FOLDERS = new Set(["cover", "poster", "gallery_image"]);

const QUALITY = 0.9;
const MIN_SAVING = 0.2;
// The WebP format cannot be wider or taller than this.
const WEBP_MAX_SIDE = 16383;
// iPhone/iPad Safari cannot draw canvases bigger than about this many pixels.
const CANVAS_MAX_PIXELS = 16_777_216;

const CONVERTIBLE = new Set(["image/jpeg", "image/png", "image/heic", "image/heif", "image/bmp", "image/avif", "image/tiff"]);
const HEIC_NAME = /\.(heic|heif)$/i;

/** The type of the file, guessing HEIC from the name when the browser leaves it blank. */
export function photoType(file) {
    if (file.type && file.type !== "application/octet-stream") return file.type;
    return HEIC_NAME.test(file.name) ? "image/heic" : file.type;
}

async function decode(file) {
    if (typeof createImageBitmap === "function") {
        try {
            return await createImageBitmap(file, { imageOrientation: "from-image" });
        } catch {
            // Fall through to an <img>, which some browsers decode more formats with.
        }
    }
    const url = URL.createObjectURL(file);
    try {
        const image = new Image();
        image.src = url;
        await image.decode();
        return image;
    } finally {
        URL.revokeObjectURL(url);
    }
}

function encode(canvas, type = "image/webp") {
    return new Promise((resolve) => canvas.toBlob(resolve, type, QUALITY));
}

/**
 * Returns { file, converted, note }. `file` is what should be uploaded.
 * Throws only when the photo cannot be read at all and the server would not accept it either.
 */
export async function photoToWebp(file, folder) {
    const type = photoType(file);
    if (!WEBP_FOLDERS.has(folder) || !CONVERTIBLE.has(type)) {
        return { file, converted: false, note: "" };
    }
    const serverAccepts = type === "image/jpeg" || type === "image/png";
    const keepOriginal = (note) => {
        if (!serverAccepts) {
            throw new Error(
                note
                    ? "This photo is too large to convert. Export it as JPG first."
                    : type.includes("hei")
                    ? "This browser cannot open HEIC photos. Use Safari, or export the photo as JPG first."
                    : "This photo format is not supported. Please use JPG, PNG, WebP or GIF."
            );
        }
        return { file, converted: false, note };
    };

    let picture;
    try {
        picture = await decode(file);
    } catch {
        return keepOriginal("");
    }

    try {
        const width = picture.naturalWidth || picture.width;
        const height = picture.naturalHeight || picture.height;
        if (!width || !height || width > WEBP_MAX_SIDE || height > WEBP_MAX_SIDE || width * height > CANVAS_MAX_PIXELS) {
            return keepOriginal("Photo is too large to convert in the browser, uploaded as is.");
        }

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d");
        if (!context) return keepOriginal("");
        context.drawImage(picture, 0, 0, width, height);

        let blob = await encode(canvas);
        // Some browsers (Safari) quietly make a PNG instead of a WebP.
        if (!blob || blob.type !== "image/webp") {
            if (serverAccepts) {
                canvas.width = canvas.height = 0;
                return keepOriginal("");
            }
            // A HEIC/AVIF/... photo the server cannot take: send a high-quality JPEG instead.
            blob = await encode(canvas, "image/jpeg");
            canvas.width = canvas.height = 0;
            if (!blob || blob.type !== "image/jpeg") return keepOriginal("");
            return {
                file: new File([blob], `${file.name.replace(/\.[^.]+$/, "") || "photo"}.jpg`, { type: "image/jpeg", lastModified: file.lastModified }),
                converted: true,
                note: "",
            };
        }
        canvas.width = canvas.height = 0; // free the memory straight away
        if (serverAccepts && blob.size > file.size * (1 - MIN_SAVING)) {
            return { file, converted: false, note: "" };
        }

        const name = `${file.name.replace(/\.[^.]+$/, "") || "photo"}.webp`;
        return {
            file: new File([blob], name, { type: "image/webp", lastModified: file.lastModified }),
            converted: true,
            note: "",
        };
    } finally {
        picture.close?.();
    }
}
