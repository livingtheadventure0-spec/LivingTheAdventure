import { useState } from "react";
import API from "../api";
import { Dialog } from "../components/AdminDialog";
import { C, btn, errorText, inputStyle, labelStyle } from "../components/adminUi";
import ImageUploadField from "../CreateEvent/Imageuploadfield";
import { Repeater, TextField, editorCss } from "./editorParts";

const EMPTY = { name: "", group_name: "", text: "", facts: [], photo_url: "", status: "draft" };

/** Add or edit one thing we build in adventure parks (zipline, climbing wall…). */
export default function AttractionDialog({ attraction, groups, onClose, onSaved }) {
  const [form, setForm] = useState(() => ({ ...EMPTY, ...attraction }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (changes) => setForm((f) => ({ ...f, ...changes }));

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    const { id, ...fields } = form;
    const payload = { ...fields, photo_url: fields.photo_url || null, facts: fields.facts.filter((f) => f.label.trim() || f.value.trim()) };
    try {
      const { data } = id ? await API.put(`/services/attractions/${id}`, payload) : await API.post("/services/attractions", payload);
      onSaved(data);
    } catch (err) {
      setError(errorText(err, "Couldn't save. Please try again."));
      setSaving(false);
    }
  };

  return (
    <Dialog title={attraction.id ? `Edit ${attraction.name}` : "Add attraction"} onClose={onClose} wide>
      <style>{editorCss}</style>
      <form onSubmit={save} style={{ display: "grid", gap: 14 }}>
        <div className="dev-two">
          <TextField label="Name" value={form.name} onChange={(v) => set({ name: v })} required maxLength={80} />
          <div>
            <TextField label="Listed under" value={form.group_name} onChange={(v) => set({ group_name: v })} maxLength={80} list="attraction-groups" placeholder="e.g. Towers and ropes" />
            <datalist id="attraction-groups">{groups.map((g) => <option key={g} value={g} />)}</datalist>
          </div>
        </div>
        <TextField label="Short description" value={form.text} onChange={(v) => set({ text: v })} rows={2} maxLength={600} />
        <div>
          <span style={{ ...labelStyle, fontSize: 12 }}>Sizes and facts. Without a photo, the first one is shown large.</span>
          <Repeater items={form.facts} onChange={(facts) => set({ facts })} empty={{ label: "", value: "" }} addLabel="Add fact" max={10} rowName={(f, i) => f.label || `Fact ${i + 1}`}>
            {(f, change) => (
              <div className="dev-two">
                <TextField label="Name" value={f.label} onChange={(v) => change({ label: v })} required maxLength={60} placeholder="Height" />
                <TextField label="Value" value={f.value} onChange={(v) => change({ value: v })} required maxLength={160} placeholder="12 m" />
              </div>
            )}
          </Repeater>
        </div>
        <ImageUploadField label="Photo" folder="gallery_image" value={form.photo_url} onChange={(url) => set({ photo_url: url })} helperText="A wide photo works best, at least 1200 pixels across." />
        <label><span style={{ ...labelStyle, fontSize: 12 }}>On the website</span>
          <select value={form.status} onChange={(e) => set({ status: e.target.value })} style={inputStyle}><option value="draft">Draft (hidden)</option><option value="published">Published</option></select>
        </label>
        {error && <p role="alert" style={{ margin: 0, color: C.red, fontSize: 13 }}>{error}</p>}
        <div className="bk-dialog-footer" style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button type="button" style={btn()} onClick={onClose}>Cancel</button>
          <button type="submit" style={btn("primary")} disabled={saving}>{saving ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </Dialog>
  );
}
