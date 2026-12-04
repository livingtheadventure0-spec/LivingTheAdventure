/**
 * Make an MP4/MOV video start playing sooner on the website, without changing it.
 *
 * Some cameras (DJI drones, some phones) save the video's index ("moov") at the
 * END of the file, so a browser must reach the end before it can play. This
 * moves that index to the front, before the media data ("mdat"), and updates
 * the positions written inside it. Nothing is re-encoded: every frame and every
 * data byte stays exactly the same, and the file keeps the same size.
 *
 * The media data is never loaded into memory: the new file is put together
 * from slices of the original file.
 */

const CONTAINERS = new Set(["moov", "trak", "mdia", "minf", "stbl", "edts", "dinf"]);
const MP4_TYPES = new Set(["video/mp4", "video/quicktime"]);

function typeOf(view, at) {
    return String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3));
}

/** Top-level atoms of the file: [{ type, start, size }], read from 16-byte headers only. */
async function topLevelAtoms(file) {
    const atoms = [];
    let pos = 0;
    while (pos < file.size) {
        if (file.size - pos < 8) throw new Error("trailing bytes");
        const head = new DataView(await file.slice(pos, Math.min(pos + 16, file.size)).arrayBuffer());
        let size = head.getUint32(0);
        const type = typeOf(head, 4);
        let header = 8;
        if (size === 1) {
            if (head.byteLength < 16) throw new Error("short header");
            size = Number(head.getBigUint64(8));
            header = 16;
        } else if (size === 0) {
            size = file.size - pos;
        }
        if (size < header || pos + size > file.size) throw new Error(`bad atom ${type}`);
        atoms.push({ type, start: pos, size });
        pos += size;
    }
    return atoms;
}

/**
 * Add `delta` to every chunk position in the index that points at or after
 * `from` (the media data that moves). Returns false if a position would not fit.
 */
function shiftChunkOffsets(moov, from, delta) {
    const view = new DataView(moov.buffer, moov.byteOffset, moov.byteLength);

    function walk(start, end) {
        let pos = start;
        while (pos + 8 <= end) {
            let size = view.getUint32(pos);
            const type = typeOf(view, pos + 4);
            let header = 8;
            if (size === 1) {
                size = Number(view.getBigUint64(pos + 8));
                header = 16;
            } else if (size === 0) {
                size = end - pos;
            }
            if (size < header || pos + size > end) throw new Error(`bad atom ${type} in index`);
            const body = pos + header;

            if (CONTAINERS.has(type)) {
                if (!walk(body, pos + size)) return false;
            } else if (type === "stco") {
                const count = view.getUint32(body + 4);
                for (let i = 0; i < count; i += 1) {
                    const at = body + 8 + 4 * i;
                    const value = view.getUint32(at);
                    if (value < from) continue;
                    if (value + delta > 0xffffffff) return false;
                    view.setUint32(at, value + delta);
                }
            } else if (type === "co64") {
                const count = view.getUint32(body + 4);
                for (let i = 0; i < count; i += 1) {
                    const at = body + 8 + 8 * i;
                    const value = view.getBigUint64(at);
                    if (value < BigInt(from)) continue;
                    view.setBigUint64(at, value + BigInt(delta));
                }
            }
            pos += size;
        }
        return true;
    }

    return walk(0, moov.byteLength);
}

/**
 * Returns { file, changed }. `file` is the video to upload: a rearranged copy
 * when the index was at the end, otherwise the original file untouched.
 * Never throws: anything unexpected simply keeps the original file.
 */
export async function videoFaststart(file) {
    if (!MP4_TYPES.has(file.type)) return { file, changed: false };
    try {
        const atoms = await topLevelAtoms(file);
        const moovIndex = atoms.findIndex((atom) => atom.type === "moov");
        const mdatIndex = atoms.findIndex((atom) => atom.type === "mdat");
        const moovCount = atoms.filter((atom) => atom.type === "moov").length;
        // Already at the front (or nothing to move): upload as is.
        if (moovCount !== 1 || mdatIndex === -1 || moovIndex < mdatIndex) return { file, changed: false };

        const { start, size } = atoms[moovIndex];
        const moov = new Uint8Array(await file.slice(start, start + size).arrayBuffer());
        if (!shiftChunkOffsets(moov, atoms[mdatIndex].start, size)) return { file, changed: false };

        // Same atoms in the same order, with the index placed just before the media data.
        const parts = [];
        atoms.forEach((atom, index) => {
            if (index === mdatIndex) parts.push(moov);
            if (atom.type !== "moov") parts.push(file.slice(atom.start, atom.start + atom.size));
        });
        const fixed = new File(parts, file.name, { type: file.type, lastModified: file.lastModified });
        if (fixed.size !== file.size) return { file, changed: false };
        return { file: fixed, changed: true };
    } catch {
        return { file, changed: false };
    }
}
