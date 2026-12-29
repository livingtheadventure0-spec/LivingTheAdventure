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

export const labelStyle = { display: "block", fontSize: 12, color: C.muted, marginBottom: 6, padding: 0 };
export const inputStyle = { boxSizing: "border-box", width: "100%", border: `1px solid ${C.border}`, borderRadius: 12, padding: "11px 12px", background: C.card, color: C.ink, fontSize: 13 };

export function btn(kind) {
  const base = { display: "inline-flex", alignItems: "center", gap: 6, minHeight: 40, padding: "8px 14px", borderRadius: 12, fontSize: 13, fontWeight: 600, cursor: "pointer", border: `1px solid ${C.border}`, background: C.card, color: C.navy };
  if (kind === "danger") return { ...base, color: C.red, borderColor: C.redBorder, background: C.redBg };
  if (kind === "dangerSolid") return { ...base, color: "#fff", border: 0, background: "#c0392b" };
  if (kind === "primary") return { ...base, color: "#fff", border: 0, background: "var(--bk-primary)" };
  return base;
}
