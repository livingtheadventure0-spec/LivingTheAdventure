// Saves a file made in the browser (ticket, receipt, trip PDF).

// iPhone or iPad. iPad Safari calls itself a Mac, so look for touch as well.
export const isApple = () => /iphone|ipad|ipod/i.test(navigator.userAgent)
    || (/macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/**
 * iPhones open a "downloaded" PDF in place of the page (with no way back in the
 * Home Screen app), so there the share menu opens instead: Save to Files, Print,
 * WhatsApp… Everywhere else it is a normal download.
 */
export async function saveFile(blob, name) {
    const file = new File([blob], name, { type: blob.type || "application/pdf" });
    if (!isApple() || !navigator.canShare?.({ files: [file] })) {
        download(file);
        return;
    }
    if (await share(file) === "needs-tap") askForTap(file);
}

/** Whether this browser's share menu accepts this kind of file. Ask before making the file. */
export const canShareFile = (name, type) => Boolean(navigator.canShare?.({ files: [new File(["x"], name, { type })] }));

/** Opens the share menu (WhatsApp, email…) with the file itself. `details`: { title, text }. */
export async function shareFile(blob, name, details) {
    const file = new File([blob], name, { type: blob.type });
    if (await share(file, details) === "needs-tap") askForTap(file, details);
}

async function share(file, details = {}) {
    try {
        await navigator.share({ ...details, files: [file] });
    } catch (err) {
        // Making the file took a while, so the browser wants a fresh tap first.
        if (err?.name === "NotAllowedError") return "needs-tap";
        // AbortError: the menu was simply closed.
        if (err?.name !== "AbortError") throw err;
    }
    return "done";
}

function download(file) {
    const url = URL.createObjectURL(file);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = file.name;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// A small "file is ready" bar at the bottom of the screen.
function askForTap(file, details) {
    document.getElementById("save-file-bar")?.remove();
    const bar = document.createElement("div");
    bar.id = "save-file-bar";
    bar.setAttribute("role", "status");
    bar.className = "fixed inset-x-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-[200] mx-auto flex max-w-sm items-center gap-2 rounded-2xl border border-white/20 bg-neutral-900 p-3 pl-4 text-white shadow-2xl shadow-black";
    const text = document.createElement("span");
    text.className = "flex-1 text-sm font-medium";
    text.textContent = "Your file is ready";
    const button = (label, className) => {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = label;
        b.className = `min-h-11 rounded-full px-4 text-sm font-semibold ${className}`;
        return b;
    };
    const close = button("Close", "text-neutral-300");
    close.onclick = () => bar.remove();
    const save = button(details ? "Share" : "Save", "bg-amber-300 text-black");
    save.onclick = () => {
        share(file, details).catch(() => download(file)).finally(() => bar.remove());
    };
    bar.append(text, close, save);
    document.body.appendChild(bar);
}
