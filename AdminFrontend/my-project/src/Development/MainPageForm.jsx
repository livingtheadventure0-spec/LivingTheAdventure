import { useState } from "react";
import { Save } from "lucide-react";
import API from "../api";
import { C, btn, errorText } from "../components/adminUi";
import ImageUploadField from "../CreateEvent/Imageuploadfield";
import { Block, TextField } from "./editorParts";

/** The heading, text and large photo at the top of livingtheadventure.in/development. */
export default function MainPageForm({ page, onSaved }) {
  const [form, setForm] = useState(page);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null); // { ok, text }
  const set = (changes) => { setForm((f) => ({ ...f, ...changes })); setMessage(null); };

  const save = async (event) => {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const { data } = await API.put("/services/main-page", { headline: form.headline, intro: form.intro, cover_url: form.cover_url || null });
      setForm(data);
      onSaved(data);
      setMessage({ ok: true, text: "Saved. Wait about 5 minutes, then refresh the website page to see it." });
    } catch (err) {
      setMessage({ ok: false, text: errorText(err, "Couldn't save. Please try again.") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save}>
      <Block title="Top of the Development page" hint="The first thing visitors see when they open Development.">
        <TextField label="Heading" value={form.headline} onChange={(headline) => set({ headline })} required maxLength={90} hint="Keep it short. Each sentence starts on a new line." />
        <TextField label="Text under the heading" value={form.intro} onChange={(intro) => set({ intro })} rows={3} maxLength={400} />
        <ImageUploadField label="Large photo" folder="cover" value={form.cover_url} onChange={(url) => set({ cover_url: url })} helperText="Use a wide photo, at least 2000 pixels across, with calm space on the left for the heading." />
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12 }}>
          <button type="submit" disabled={busy} style={{ ...btn("primary"), padding: "10px 18px", opacity: busy ? 0.6 : 1 }}><Save size={15} /> {busy ? "Saving…" : "Save"}</button>
          {message && <p role={message.ok ? "status" : "alert"} style={{ margin: 0, fontSize: 13, color: message.ok ? "var(--bk-green)" : C.red }}>{message.text}</p>}
        </div>
      </Block>
    </form>
  );
}
