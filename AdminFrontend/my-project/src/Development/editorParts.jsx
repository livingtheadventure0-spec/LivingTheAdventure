import { useId } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { C, btn, inputStyle, labelStyle } from "../components/adminUi";
import { moved } from "./helpers";

/** Building blocks of the Development editors (services and park attractions). */

/** A labelled text box. With `rows` it is a larger box for paragraphs. */
export function TextField({ label, value, onChange, hint, rows, lang, ...rest }) {
  const id = useId();
  const props = { id, lang, value: value || "", onChange: (e) => onChange(e.target.value), style: { ...inputStyle, fontSize: 14, fontFamily: "inherit", ...(rows ? { resize: "vertical", lineHeight: 1.5 } : {}) }, ...rest };
  return (
    <div style={{ minWidth: 0 }}>
      <label htmlFor={id} style={{ ...labelStyle, fontSize: 12 }}>{label}</label>
      {rows ? <textarea rows={rows} {...props} /> : <input {...props} />}
      {hint && <p style={{ margin: "5px 0 0", fontSize: 12, color: C.muted, lineHeight: 1.4 }}>{hint}</p>}
    </div>
  );
}

/** English and Marathi side by side. The Marathi box appears only when Marathi is turned on. */
export function TwoLanguages({ label, field, item, onChange, marathi, ...rest }) {
  return (
    <div className="dev-two">
      <TextField label={marathi ? `${label} (English)` : label} value={item[field]} onChange={(v) => onChange({ [field]: v })} {...rest} />
      {marathi && <TextField label={`${label} (मराठी)`} lang="mr" value={item[`${field}_mr`]} onChange={(v) => onChange({ [`${field}_mr`]: v })} {...rest} hint={undefined} required={false} placeholder="" />}
    </div>
  );
}

export function Switch({ checked, onChange, label, hint }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)}
      style={{ display: "flex", gap: 12, alignItems: "start", textAlign: "left", width: "100%", padding: "12px 14px", borderRadius: 10, border: `1px solid ${C.border}`, background: C.card, color: C.ink, cursor: "pointer" }}>
      <span aria-hidden="true" style={{ flexShrink: 0, marginTop: 1, width: 36, height: 20, borderRadius: 99, padding: 2, background: checked ? "#1E4FB4" : "#94a3b8" }}>
        <span style={{ display: "block", width: 16, height: 16, borderRadius: 99, background: "#fff", transform: checked ? "translateX(16px)" : "none", transition: "transform .15s" }} />
      </span>
      <span>
        <span style={{ display: "block", fontSize: 14, fontWeight: 600 }}>{label}</span>
        {hint && <span style={{ display: "block", fontSize: 12, color: C.muted, marginTop: 2, lineHeight: 1.4 }}>{hint}</span>}
      </span>
    </button>
  );
}

/** A titled block of the editor. */
export function Block({ title, hint, children }) {
  return (
    <section style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: "clamp(16px, 2.5vw, 24px)", marginBottom: 16 }}>
      <h2 style={{ margin: 0, fontSize: 17, color: C.navy }}>{title}</h2>
      {hint && <p style={{ margin: "4px 0 0", fontSize: 13, color: C.muted, lineHeight: 1.5 }}>{hint}</p>}
      <div style={{ display: "grid", gap: 14, marginTop: 16 }}>{children}</div>
    </section>
  );
}

export function MoveButtons({ index, count, onMove, name }) {
  const style = { ...btn(), padding: 8 };
  return (
    <>
      <button type="button" style={{ ...style, opacity: index === 0 ? 0.35 : 1 }} disabled={index === 0} onClick={() => onMove(index, index - 1)} aria-label={`Move ${name} up`}><ArrowUp size={15} /></button>
      <button type="button" style={{ ...style, opacity: index === count - 1 ? 0.35 : 1 }} disabled={index === count - 1} onClick={() => onMove(index, index + 1)} aria-label={`Move ${name} down`}><ArrowDown size={15} /></button>
    </>
  );
}

/** A list whose rows can be added, moved and removed. `children(row, change, index)` draws one row. */
export function Repeater({ items, onChange, empty, addLabel, rowName, max, children }) {
  const change = (index) => (changes) => onChange(items.map((row, i) => (i === index ? { ...row, ...changes } : row)));
  return (
    <div style={{ display: "grid", gap: 12 }}>
      {items.map((row, i) => (
        <div key={i} style={{ border: `1px solid ${C.border}`, borderRadius: 10, padding: 14 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 12 }}>
            <strong style={{ flex: 1, minWidth: 0, fontSize: 13, color: C.muted, overflowWrap: "anywhere" }}>{rowName(row, i)}</strong>
            <MoveButtons index={i} count={items.length} name={rowName(row, i)} onMove={(from, to) => onChange(moved(items, from, to))} />
            <button type="button" style={{ ...btn(), padding: 8, color: C.red }} onClick={() => onChange(items.filter((_, k) => k !== i))} aria-label={`Remove ${rowName(row, i)}`}><Trash2 size={15} /></button>
          </div>
          <div style={{ display: "grid", gap: 12 }}>{children(row, change(i), i)}</div>
        </div>
      ))}
      {items.length < max && <div><button type="button" style={btn()} onClick={() => onChange([...items, { ...empty }])}><Plus size={14} /> {addLabel}</button></div>}
    </div>
  );
}

export const editorCss = `
  .dev-two { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(min(260px, 100%), 1fr)); }
  .dev-row { display: flex; align-items: center; gap: 12px }
  @media (max-width: 640px) {
    .dev-row { flex-wrap: wrap }
    .dev-row-main { flex-basis: calc(100% - 84px) !important }
    .dev-row-actions { width: 100%; justify-content: flex-end }
  }
`;
