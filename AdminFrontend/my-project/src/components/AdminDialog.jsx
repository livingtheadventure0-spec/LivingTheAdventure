import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { C, labelStyle } from "./adminUi";

/**
 * Shared pop-up window for admin forms. A centred card on wide screens and a
 * sheet that slides up from the bottom on phones, with the buttons
 * (class "bk-dialog-footer") always in view.
 */

export function Field({ label, children, full }) {
  return (
    <label style={{ display: "block", gridColumn: full ? "1 / -1" : undefined }}>
      <span style={labelStyle}>{label}</span>
      {children}
    </label>
  );
}

export function Dialog({ title, children, onClose, wide }) {
  const backdrop = useRef(null);
  useEffect(() => {
    // With one pop-up on top of another, Escape closes only the top one.
    const onKey = (e) => {
      if (e.key === "Escape" && [...document.querySelectorAll(".bk-dialog-backdrop")].pop() === backdrop.current) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  // Drawn on <body> so a scrolled or clipped page section can't hide it.
  return createPortal(
    <div ref={backdrop} role="dialog" aria-modal="true" aria-label={title} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className="bk-dialog-backdrop"
      style={{ position: "fixed", inset: 0, background: "rgba(10,15,30,.55)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <style>{`
        .bk-dialog input, .bk-dialog select { font-size: 16px }
        .bk-dialog button:disabled { opacity: .45; cursor: not-allowed }
        .bk-dialog-footer { position: sticky; bottom: -22px; background: var(--bk-card); padding: 14px 0 4px; margin-bottom: -4px }
        @media (max-width: 560px) {
          .bk-dialog-backdrop { align-items: flex-end !important; padding: 0 !important }
          .bk-dialog { max-width: none !important; border-radius: 18px 18px 0 0 !important; max-height: 92vh !important; padding: 18px 16px calc(16px + env(safe-area-inset-bottom)) !important }
          .bk-dialog-footer { bottom: calc(-16px - env(safe-area-inset-bottom)); display: grid !important; grid-template-columns: 1fr 1fr }
          .bk-dialog-footer > button { justify-content: center; padding: 12px !important }
          .bk-dialog-actions { flex-direction: column; align-items: stretch !important }
          .bk-dialog-actions > button { justify-content: center; padding: 11px !important }
        }
      `}</style>
      <div className="bk-dialog" style={{ background: C.card, color: C.ink, borderRadius: 14, width: "100%", maxWidth: wide ? 640 : 460, maxHeight: "90vh", overflowY: "auto", padding: 22, border: `1px solid ${C.border}` }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
          <h2 style={{ margin: 0, fontSize: 18, color: C.navy }}>{title}</h2>
          <button onClick={onClose} aria-label="Close" style={{ border: 0, background: "transparent", color: C.muted, cursor: "pointer" }}><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
