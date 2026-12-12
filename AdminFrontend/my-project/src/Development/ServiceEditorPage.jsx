import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Eye, FileText, Save } from "lucide-react";
import API from "../api";
import Navbar from "../components/Navbar/NavBar";
import { C, btn, errorText, inputStyle, labelStyle } from "../components/adminUi";
import GalleryUploadField from "../CreateEvent/Galleryuploadfield";
import ImageUploadField from "../CreateEvent/Imageuploadfield";
import { Block, Repeater, Switch, TextField, TwoLanguages, editorCss } from "./editorParts";
import { FILE_KINDS, uploadBrochure } from "./uploadBrochure";
import { WEBSITE } from "./helpers";

const EMPTY = {
  name: "", name_mr: "", tagline: "", tagline_mr: "", description: "", description_mr: "", cover_url: "", facts: [], sections: [], safety: [],
  questions: [], gallery: [], brochure_url: "", presentation_url: "", form_type: "general", show_attractions: false, featured: false, status: "draft",
};
const ITEM = { name: "", name_mr: "", text: "", text_mr: "", photo_url: "", session: null };
const FORMS = [
  ["school", "School: school name and number of students"],
  ["company", "Company: company name and team size"],
  ["site", "Land or property: site location"],
  ["general", "General: group name and number of people"],
];

const toPayload = (service) => {
  const payload = { ...service, cover_url: service.cover_url || null, brochure_url: service.brochure_url || null, presentation_url: service.presentation_url || null,
    sections: service.sections.map((s) => ({ ...s, items: s.items.map((item) => ({ ...item, photo_url: item.photo_url || null, session: Number(item.session) || null })) })) };
  delete payload.id;
  delete payload.slug;
  return payload;
};

/** Add or edit one service of the website's Development page. */
export default function ServiceEditorPage() {
  const { id } = useParams();
  return <Editor key={id} id={id === "new" ? null : Number(id)} />;
}

function Editor({ id }) {
  const navigate = useNavigate();
  const [service, setService] = useState(id ? null : EMPTY);
  const [saved, setSaved] = useState(id ? null : EMPTY);
  const [marathi, setMarathi] = useState(false);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState(null); // { ok, text }

  useEffect(() => {
    if (!id) return undefined;
    let active = true;
    API.get("/services/all").then(({ data }) => {
      if (!active) return;
      const found = data.services.find((s) => s.id === id);
      if (!found) { setMessage({ ok: false, text: "This service was not found. It may have been deleted." }); return; }
      setService(found);
      setSaved(found);
      setMarathi(Boolean(found.name_mr));
    }).catch((err) => { if (active) setMessage({ ok: false, text: errorText(err, "Couldn't load this service.") }); });
    return () => { active = false; };
  }, [id]);

  const dirty = Boolean(service) && JSON.stringify(service) !== JSON.stringify(saved);
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const set = (changes) => { setService((s) => ({ ...s, ...changes })); setMessage(null); };

  const save = async (event) => {
    event.preventDefault();
    setBusy("save");
    setMessage(null);
    try {
      const { data } = id ? await API.put(`/services/${id}`, toPayload(service)) : await API.post("/services", toPayload(service));
      setService(data);
      setSaved(data);
      setMessage({ ok: true, text: data.status === "published" ? "Saved. Wait about 5 minutes, then refresh the website page to see it." : "Saved as a draft. Visitors can't see it yet." });
      if (!id) navigate(`/admin/development/${data.id}`, { replace: true });
    } catch (err) {
      setMessage({ ok: false, text: errorText(err, "Couldn't save. Please try again.") });
    } finally {
      setBusy("");
    }
  };

  const preview = async () => {
    // Opened first, while the click still counts, so the browser doesn't block the new tab.
    const tab = window.open("", "_blank");
    try {
      const { data } = await API.get(`/services/${id}/preview-link`);
      const address = `${WEBSITE}/development/${data.slug}?preview=${data.token}`;
      if (tab) { tab.opener = null; tab.location.href = address; } else setMessage({ ok: false, text: "Your browser blocked the new tab. Allow pop-ups for this site and try again." });
    } catch (err) {
      tab?.close();
      setMessage({ ok: false, text: errorText(err, "Couldn't open the preview.") });
    }
  };

  const pickFile = (kind) => async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setBusy(kind.field);
    setMessage(null);
    try {
      set({ [kind.field]: await uploadBrochure(file, kind) });
    } catch (err) {
      setMessage({ ok: false, text: errorText(err, "Couldn't upload the file.") });
    } finally {
      setBusy("");
    }
  };

  const two = { marathi };
  return (
    <div style={{ background: "var(--bk-cream)", minHeight: "100vh", fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif", color: C.ink }}>
      <Navbar />
      <style>{editorCss}</style>
      <main style={{ padding: "clamp(16px, 3vw, 42px)", maxWidth: 900, margin: "0 auto" }}>
        <Link to="/admin/development" onClick={(e) => { if (dirty && !window.confirm("Leave without saving your changes?")) e.preventDefault(); }} style={{ display: "inline-flex", alignItems: "center", gap: 6, color: C.muted, fontSize: 13, textDecoration: "none", marginBottom: 10 }}><ArrowLeft size={14} /> Development</Link>
        <h1 style={{ fontSize: "clamp(24px,3.5vw,34px)", margin: "0 0 18px", fontWeight: 600 }}>{id ? saved?.name || "Service" : "Add service"}</h1>

        {!service && !message && <p style={{ color: C.muted }}>Loading…</p>}
        {!service && message && <p role="alert" style={{ color: C.red }}>{message.text}</p>}
        {service && (
          <form onSubmit={save}>
            <Block title="Name and introduction">
              <Switch checked={marathi} onChange={setMarathi} label="Also write in Marathi" hint="Visitors get a language switch once the name and the one-line summary are written in Marathi. Turning this off only hides the Marathi boxes here." />
              <TwoLanguages label="Name" field="name" item={service} onChange={set} {...two} required maxLength={80} />
              <TwoLanguages label="One-line summary" field="tagline" item={service} onChange={set} {...two} maxLength={200} />
              <TwoLanguages label="Introduction" field="description" item={service} onChange={set} {...two} rows={5} maxLength={4000} />
              <ImageUploadField label="Main photo" folder="cover" value={service.cover_url} onChange={(url) => set({ cover_url: url })} helperText="Shown at the top of the page and on WhatsApp. Use your own wide photo, at least 1600 pixels across." />
            </Block>

            <Block title="Key facts" hint="Short facts beside the introduction, like age group, group size, number of days, place.">
              <Repeater items={service.facts} onChange={(facts) => set({ facts })} empty={{ label: "", value: "", label_mr: "", value_mr: "" }} addLabel="Add fact" max={12} rowName={(f, i) => f.label || `Fact ${i + 1}`}>
                {(f, change) => (<>
                  <TwoLanguages label="Fact" field="label" item={f} onChange={change} {...two} required maxLength={60} placeholder="Age group" />
                  <TwoLanguages label="Detail" field="value" item={f} onChange={change} {...two} required maxLength={160} placeholder="8 to 16 years" />
                </>)}
              </Repeater>
            </Block>

            <Block title="Sessions and activities" hint="Group activities under a heading, like Climb and cross. An activity with a photo shows as a large picture.">
              <Repeater items={service.sections} onChange={(sections) => set({ sections })} empty={{ title: "", title_mr: "", text: "", text_mr: "", items: [] }} addLabel="Add heading" max={12} rowName={(s, i) => s.title || `Heading ${i + 1}`}>
                {(section, change) => (<>
                  <TwoLanguages label="Heading" field="title" item={section} onChange={change} {...two} required maxLength={100} placeholder="Climb and cross" />
                  <TwoLanguages label="Text beside the heading (optional)" field="text" item={section} onChange={change} {...two} rows={2} maxLength={400} />
                  {/* Opens by itself when a box inside still needs filling in, so Save can point to it. */}
                  <details onInvalidCapture={(e) => { e.currentTarget.open = true; }}>
                    <summary style={{ cursor: "pointer", fontSize: 14, fontWeight: 600, padding: "6px 0" }}>Activities ({section.items.length})</summary>
                    <div style={{ marginTop: 10 }}>
                      <Repeater items={section.items} onChange={(items) => change({ items })} empty={ITEM} addLabel="Add activity" max={40} rowName={(a, i) => a.name || `Activity ${i + 1}`}>
                        {(item, changeItem) => (<>
                          <TwoLanguages label="Activity" field="name" item={item} onChange={changeItem} {...two} required maxLength={100} />
                          <TwoLanguages label="Short description" field="text" item={item} onChange={changeItem} {...two} rows={2} maxLength={600} />
                          <ImageUploadField label="Photo (optional)" folder="gallery_image" value={item.photo_url} onChange={(url) => changeItem({ photo_url: url })} />
                          <TextField label="Session number (optional)" type="number" min={1} max={20} value={item.session} onChange={(session) => changeItem({ session })} hint="With two or more sessions, the page also shows a plan of what happens in each one." />
                        </>)}
                      </Repeater>
                    </div>
                  </details>
                </>)}
              </Repeater>
              <Switch checked={service.show_attractions} onChange={(show_attractions) => set({ show_attractions })} label="Show the park attractions" hint="Adds the zipline, climbing wall and other attractions, which visitors can add to their enquiry." />
            </Block>

            <Block title="Safety" hint="Only what is true for every group: trainers and their certificates, equipment, first aid, insurance. Parents read this first.">
              <Repeater items={service.safety} onChange={(safety) => set({ safety })} empty={{ text: "", text_mr: "" }} addLabel="Add safety point" max={20} rowName={(_, i) => `Safety point ${i + 1}`}>
                {(s, change) => <TwoLanguages label="Point" field="text" item={s} onChange={change} {...two} required maxLength={400} />}
              </Repeater>
            </Block>

            <Block title="Photo gallery">
              <GalleryUploadField label="Photo gallery" folder="gallery_image" values={service.gallery} onChange={(gallery) => set({ gallery })} helperText="Use your own photos. For photos of children, ask the school or parents first." />
            </Block>

            <Block title="PDF and PPT" hint="The website makes both files by itself from this page, with the newest text and photos. Visitors can download and share them. Upload your own file only if you want it used instead.">
              {FILE_KINDS.map((kind) => {
                const url = service[kind.field];
                return (
                  <div key={kind.field} style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                    <strong style={{ width: 40, fontSize: 14 }}>{kind.label}</strong>
                    <span style={{ flex: "1 1 180px", fontSize: 13, color: C.muted }}>{url ? "Your own file is used." : "Made by the website."}</span>
                    {url && <a href={url} target="_blank" rel="noreferrer" style={{ fontSize: 13, color: "var(--bk-blue)" }}>Open file</a>}
                    {url && <button type="button" style={{ ...btn(), color: C.red }} onClick={() => set({ [kind.field]: "" })}>Remove</button>}
                    <label style={{ ...btn(), position: "relative", opacity: busy ? 0.6 : 1 }}>
                      <FileText size={14} /> {busy === kind.field ? "Uploading…" : `${url ? "Replace" : "Upload my own"} ${kind.label}`}
                      <input type="file" accept={kind.accept} disabled={Boolean(busy)} onChange={pickFile(kind)} style={{ position: "absolute", width: 1, height: 1, opacity: 0 }} />
                    </label>
                  </div>
                );
              })}
              <p style={{ margin: 0, fontSize: 12, color: C.muted }}>In your own files, check that the phone number is 93077 85807. Your own file does not change when you edit this page.</p>
            </Block>

            <Block title="Common questions">
              <Repeater items={service.questions} onChange={(questions) => set({ questions })} empty={{ question: "", answer: "", question_mr: "", answer_mr: "" }} addLabel="Add question" max={20} rowName={(q, i) => q.question || `Question ${i + 1}`}>
                {(q, change) => (<>
                  <TwoLanguages label="Question" field="question" item={q} onChange={change} {...two} required maxLength={200} />
                  <TwoLanguages label="Answer" field="answer" item={q} onChange={change} {...two} required rows={3} maxLength={1500} />
                </>)}
              </Repeater>
            </Block>

            <Block title="On the website">
              <label><span style={{ ...labelStyle, fontSize: 12 }}>What the enquiry form asks for</span>
                <select value={service.form_type} onChange={(e) => set({ form_type: e.target.value })} style={{ ...inputStyle, fontSize: 14 }}>{FORMS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
              </label>
              <Switch checked={service.featured} onChange={(featured) => set({ featured })} label="Large photo on the Development page" hint="Also shows its activities or attractions below it. Looks best with two." />
              <Switch checked={service.status === "published"} onChange={(on) => set({ status: on ? "published" : "draft" })} label="Published" hint={service.status === "published" ? "Visitors can see this page after you save." : "Draft. Only you can see it, with Preview."} />
            </Block>

            <div style={{ position: "sticky", bottom: 0, zIndex: 5, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10, padding: "12px 14px", background: C.card, border: `1px solid ${C.border}`, borderRadius: 12 }}>
              <p role={message && !message.ok ? "alert" : "status"} style={{ flex: "1 1 250px", margin: 0, fontSize: 13, color: message ? (message.ok ? "var(--bk-green)" : C.red) : C.muted }}>{message?.text || (dirty ? "You have unsaved changes." : "")}</p>
              {id && <button type="button" onClick={preview} disabled={dirty} title={dirty ? "Save first, then preview" : undefined} style={{ ...btn(), padding: "10px 16px", opacity: dirty ? 0.5 : 1 }}><Eye size={15} /> Preview</button>}
              <button type="submit" disabled={Boolean(busy)} style={{ ...btn("primary"), padding: "10px 18px", opacity: busy ? 0.6 : 1 }}><Save size={15} /> {busy === "save" ? "Saving…" : "Save"}</button>
            </div>
          </form>
        )}
      </main>
    </div>
  );
}
