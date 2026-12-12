import qrcode from "qrcode-generator";

/** The event's page on the live website. `id` is the short event number. */
export const eventLink = (event) => `https://www.livingtheadventure.in/eventDetails/${event.id}`;

const SIZE = 1080; // an Instagram post is 1080 wide
const NAVY = "#0B2463";
const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

function drawQr(ctx, text, left, top, size, color) {
  const qr = qrcode(0, "Q"); // still scans with a quarter of it covered or blurred
  qr.addData(text);
  qr.make();
  const count = qr.getModuleCount();
  // Whole pixels only, so the squares stay sharp; the rest is white edge.
  const cell = Math.floor(size / (count + 8)); // 4 empty squares on each side, needed for scanning
  const gap = Math.floor((size - cell * count) / 2);
  ctx.fillStyle = color;
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (qr.isDark(row, col)) ctx.fillRect(left + gap + col * cell, top + gap + row * cell, cell, cell);
    }
  }
}

function wrap(ctx, text, width, maxLines) {
  const lines = [];
  let line = "";
  for (const word of text.trim().split(/\s+/)) {
    const longer = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(longer).width > width) {
      lines.push(line);
      line = word;
    } else line = longer;
  }
  lines.push(line);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  let last = kept[maxLines - 1];
  while (last && ctx.measureText(`${last}…`).width > width) last = last.slice(0, -1);
  kept[maxLines - 1] = `${last.trimEnd()}…`;
  return kept;
}

/**
 * Draws the QR picture on `canvas`: the code alone, or with the event name around it.
 * Without a background the picture is see-through; `light` makes the code white, for dark photos.
 */
export function drawEventQr(canvas, event, { withName = true, background = true, light = false } = {}) {
  const color = !background && light ? "#FFFFFF" : NAVY;
  const ctx = canvas.getContext("2d");
  const titleFont = `700 60px ${FONT}`;
  ctx.font = titleFont;
  const lines = withName ? wrap(ctx, event.title || "", SIZE - 140, 2) : [];
  const top = withName ? 70 + lines.length * 72 : 0;
  const qrSize = withName ? 900 : SIZE;

  canvas.width = SIZE;
  canvas.height = withName ? top + qrSize + 130 : SIZE;
  if (background) {
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  drawQr(ctx, eventLink(event), (SIZE - qrSize) / 2, top, qrSize, color);
  if (!withName) return;

  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.font = titleFont;
  lines.forEach((line, i) => ctx.fillText(line, SIZE / 2, 110 + i * 72));
  ctx.font = `600 40px ${FONT}`;
  ctx.fillText("Scan to see dates and book", SIZE / 2, top + qrSize + 20);
  ctx.font = `400 34px ${FONT}`;
  ctx.fillText("livingtheadventure.in", SIZE / 2, top + qrSize + 76);
}

export const qrFileName = (event, background = true) => `${(event.title || "event").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "event"}-qr${background ? "" : "-no-background"}.png`;
