/** Shared styles and helpers for admin forms (see AdminDialog.jsx). */

export const C = {
  card: "var(--bk-card)", navy: "var(--bk-navy)", ink: "var(--bk-ink)", border: "var(--bk-border)",
  muted: "var(--bk-muted)", red: "var(--bk-red)", redBg: "var(--bk-red-bg)", redBorder: "var(--bk-red-border)",
};

export function errorText(err, fallback) {
  const detail = err?.response?.data?.detail;
  if (Array.isArray(detail)) return detail.map((d) => d.msg).join(", ");
  return detail || err?.message || fallback;
}

export const labelStyle = { display: "block", fontSize: 11, color: C.muted, marginBottom: 6, padding: 0 };
export const inputStyle = { boxSizing: "border-box", width: "100%", border: `1px solid ${C.border}`, borderRadius: 8, padding: "10px 11px", background: C.card, color: C.ink, fontSize: 13 };

export function btn(kind) {
  const base = { display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 12px", borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: "pointer", border: `1px solid ${C.border}`, background: C.card, color: C.navy };
  if (kind === "danger") return { ...base, color: C.red, borderColor: C.redBorder, background: C.redBg };
  if (kind === "dangerSolid") return { ...base, color: "#fff", border: 0, background: "#c0392b" };
  if (kind === "primary") return { ...base, color: "#fff", border: 0, background: "#0F3D91" };
  return base;
}
