import { useEffect, useRef, useState } from "react";
import { Check, Copy, Download, ExternalLink, Share2 } from "lucide-react";
import { Dialog } from "../components/AdminDialog";
import { btn, C, inputStyle, labelStyle } from "../components/adminUi";
import { drawEventQr, eventLink, qrFileName } from "./eventQr";

const toPng = (canvas) => new Promise((resolve, reject) => {
  canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("No picture"))), "image/png");
});
// Phones can hand the picture straight to Instagram or WhatsApp.
const canSharePictures = () => {
  try {
    return window.matchMedia("(pointer: coarse)").matches
      && Boolean(navigator.canShare?.({ files: [new File([""], "qr.png", { type: "image/png" })] }));
  } catch { return false; }
};

// Grey squares behind a see-through picture, dark ones behind a white code.
const checks = (a, b) => `repeating-conic-gradient(${a} 0% 25%, ${b} 0% 50%) 0 0 / 18px 18px`;

function Choice({ label, value, options, onChange }) {
  return (
    <div role="group" aria-label={label} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
      <span style={{ fontSize: 13 }}>{label}</span>
      <div style={{ display: "flex", gap: 6 }}>
        {options.map(([text, v]) => (
          <button key={text} type="button" aria-pressed={value === v} onClick={() => onChange(v)}
            style={{ ...btn(value === v ? "primary" : undefined), border: `1px solid ${value === v ? "#0F3D91" : C.border}`, minWidth: 84, justifyContent: "center" }}>
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

/** An event's website link and QR code, ready to copy into a post. */
export default function ShareEventDialog({ event, onClose }) {
  const canvas = useRef(null);
  const [withName, setWithName] = useState(true);
  const [background, setBackground] = useState(true);
  const [light, setLight] = useState(false); // white code, only without a background
  const [done, setDone] = useState(""); // "link" or "qr", just copied
  const [problem, setProblem] = useState("");
  const [sharing] = useState(canSharePictures);
  const link = eventLink(event);
  const published = event.status === "published";

  useEffect(() => { drawEventQr(canvas.current, event, { withName, background, light }); }, [event, withName, background, light]);
  useEffect(() => {
    if (!done) return undefined;
    const t = setTimeout(() => setDone(""), 2500);
    return () => clearTimeout(t);
  }, [done]);

  const copyLink = async () => {
    setProblem("");
    try {
      await navigator.clipboard.writeText(link);
      setDone("link");
    } catch { setProblem("Couldn't copy. Press and hold the link to copy it."); }
  };
  const copyQr = async () => {
    setProblem("");
    try {
      // Safari only allows this when it gets the promise, not the finished picture.
      await navigator.clipboard.write([new ClipboardItem({ "image/png": toPng(canvas.current) })]);
      setDone("qr");
    } catch { setProblem("This browser can't copy pictures. Use Download instead."); }
  };
  const download = async () => {
    setProblem("");
    try {
      const url = URL.createObjectURL(await toPng(canvas.current));
      const a = document.createElement("a");
      a.href = url;
      a.download = qrFileName(event, background);
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch { setProblem("Couldn't download the QR code. Please try again."); }
  };
  const share = async () => {
    setProblem("");
    try {
      const file = new File([await toPng(canvas.current)], qrFileName(event, background), { type: "image/png" });
      await navigator.share({ files: [file] });
    } catch (err) {
      if (err?.name !== "AbortError") setProblem("Couldn't open sharing. Use Download instead.");
    }
  };
  const wide = { justifyContent: "center", padding: "11px 12px", fontSize: 13 };

  return (
    <Dialog title="QR code & link" onClose={onClose}>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 14 }}>
        <p style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>{event.title}</p>
        {!published && (
          <p role="alert" style={{ margin: 0, fontSize: 13, color: "var(--bk-amber)" }}>
            This event is not published, so customers can&apos;t open this link yet. Publish it before you post.
          </p>
        )}

        <div>
          <label htmlFor="event-link" style={labelStyle}>Event link</label>
          <div style={{ display: "flex", gap: 8 }}>
            <input id="event-link" readOnly value={link} onFocus={(e) => e.target.select()} style={{ ...inputStyle, minWidth: 0, flex: 1 }} />
            <button type="button" onClick={copyLink} style={{ ...btn("primary"), whiteSpace: "nowrap" }}>
              {done === "link" ? <Check size={14} /> : <Copy size={14} />}{done === "link" ? "Copied" : "Copy link"}
            </button>
          </div>
          <a href={link} target="_blank" rel="noreferrer" style={{ display: "inline-flex", alignItems: "center", gap: 5, marginTop: 8, fontSize: 12, color: C.navy }}>
            Open the event page <ExternalLink size={12} />
          </a>
        </div>

        <div style={{ textAlign: "center" }}>
          <canvas ref={canvas} role="img" aria-label={`QR code for ${event.title}`}
            style={{ display: "block", margin: "0 auto", width: withName ? 220 : 200, maxWidth: "100%", height: "auto", background: background ? "#fff" : light ? checks("#334155", "#475569") : checks("#fff", "#e5e9f0"), border: `1px solid ${C.border}`, borderRadius: 10 }} />
          <label style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 8, marginTop: 10, fontSize: 13, cursor: "pointer" }}>
            <input type="checkbox" checked={withName} onChange={(e) => setWithName(e.target.checked)} /> Show the event name
          </label>
        </div>

        <div style={{ display: "grid", gap: 8 }}>
          <Choice label="Background" value={background} onChange={setBackground} options={[["White", true], ["None", false]]} />
          {!background && <>
            <Choice label="Code colour" value={light} onChange={setLight} options={[["Dark", false], ["White", true]]} />
            <p style={{ margin: 0, fontSize: 12, color: C.muted }}>
              {light ? "Put it on a plain, dark part of your photo." : "Put it on a plain, light part of your photo."} Scan it once with your phone before you post.
            </p>
          </>}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <button type="button" onClick={copyQr} style={{ ...btn("primary"), ...wide }}>
            {done === "qr" ? <Check size={15} /> : <Copy size={15} />}{done === "qr" ? "Copied" : "Copy QR"}
          </button>
          <button type="button" onClick={download} style={{ ...btn(), ...wide }}><Download size={15} /> Download</button>
          {sharing && <button type="button" onClick={share} style={{ ...btn(), ...wide, gridColumn: "1 / -1" }}><Share2 size={15} /> Share picture</button>}
        </div>
        <p role="status" style={{ margin: 0, fontSize: 13, color: C.red, display: problem ? "block" : "none" }}>{problem}</p>
        <p style={{ margin: 0, fontSize: 12, color: C.muted }}>
          Links in an Instagram caption can&apos;t be tapped. Put the link in your bio or a story&apos;s Link sticker, and the QR on the picture.
        </p>
      </div>
    </Dialog>
  );
}
