import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ExternalLink, Image as ImageIcon, Pencil, Plus, Trash2 } from "lucide-react";
import API from "../api";
import Navbar from "../components/Navbar/NavBar";
import { Dialog } from "../components/AdminDialog";
import { C, btn, errorText } from "../components/adminUi";
import AttractionDialog from "./AttractionDialog";
import MainPageForm from "./MainPageForm";
import { MoveButtons, editorCss } from "./editorParts";
import { WEBSITE, moved } from "./helpers";

/**
 * Website > Development: the services on livingtheadventure.in/development
 * (school camp, adventure parks…) and the catalogue of park attractions.
 * Backend: /services and /services/attractions.
 */
export default function DevelopmentPage() {
  const [params, setParams] = useSearchParams();
  const tab = ["attractions", "page"].includes(params.get("tab")) ? params.get("tab") : "services";
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(null); // an attraction, or {} for a new one
  const [deleting, setDeleting] = useState(null); // { kind, row }
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => API.get("/services/all")
    .then(({ data: d }) => { setData(d); setError(""); })
    .catch((err) => setError(errorText(err, "Couldn't load the Development page."))), [setData]);
  useEffect(() => { load(); }, [load]);

  const rows = (tab !== "page" && data?.[tab]) || [];
  const path = tab === "services" ? "/services" : "/services/attractions";

  const move = async (from, to) => {
    const next = moved(rows, from, to);
    setData((d) => ({ ...d, [tab]: next }));
    try {
      await API.put(`${path}/order`, { ids: next.map((r) => r.id) });
    } catch (err) {
      setError(errorText(err, "Couldn't save the new order."));
      load();
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await API.delete(`${deleting.kind === "services" ? "/services" : "/services/attractions"}/${deleting.row.id}`);
      setData((d) => ({ ...d, [deleting.kind]: d[deleting.kind].filter((r) => r.id !== deleting.row.id) }));
      setError("");
    } catch (err) {
      setError(errorText(err, "Couldn't delete it."));
    } finally {
      setBusy(false);
      setDeleting(null);
    }
  };

  const hidden = (data?.attractions || []).filter((a) => a.status !== "published").length;
  return (
    <div style={{ background: "var(--bk-cream)", minHeight: "100vh", fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif", color: C.ink }}>
      <Navbar />
      <style>{editorCss}</style>
      <main style={{ padding: "clamp(16px, 3vw, 42px)", maxWidth: 1000, margin: "0 auto" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start", gap: 12, flexWrap: "wrap", marginBottom: 18 }}>
          <div>
            <h1 style={{ fontSize: "clamp(26px,4vw,38px)", margin: 0, fontWeight: 600 }}>Development</h1>
            <p style={{ color: C.muted, margin: "8px 0 0", fontSize: 14, lineHeight: 1.5, maxWidth: 560 }}>
              Camps, adventure parks and training on your website. Visitors see only what is published. Changes can take about 5 minutes. If you still see the old text, refresh the page.
            </p>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <a href={`${WEBSITE}/development`} target="_blank" rel="noreferrer" style={{ ...btn(), textDecoration: "none" }}><ExternalLink size={14} /> Open page</a>
            {tab === "services"
              ? <Link to="/admin/development/new" style={{ ...btn("primary"), textDecoration: "none" }}><Plus size={14} /> Add service</Link>
              : tab === "attractions" && <button type="button" onClick={() => setEditing({})} style={btn("primary")}><Plus size={14} /> Add attraction</button>}
          </div>
        </div>

        <div role="tablist" aria-label="What to edit" style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 16 }}>
          {[["services", "Services"], ["attractions", "Park attractions"], ["page", "Top of the page"]].map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setParams(id === "services" ? {} : { tab: id }, { replace: true })}
              style={{ border: `1px solid ${tab === id ? C.navy : C.border}`, background: tab === id ? "var(--bk-primary)" : C.card, color: tab === id ? "var(--bk-cream)" : C.ink, borderRadius: 999, padding: "9px 16px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
              {label}{data && id !== "page" ? ` (${data[id].length})` : ""}
            </button>
          ))}
        </div>

        {error && <div role="alert" style={{ padding: 14, marginBottom: 16, background: C.redBg, border: `1px solid ${C.redBorder}`, borderRadius: 10, color: C.red, fontSize: 13 }}>{error}</div>}
        {tab === "attractions" && (
          <p style={{ margin: "0 0 14px", fontSize: 13, color: C.muted, lineHeight: 1.5 }}>
            This list shows on every service with "Show the park attractions" turned on.{hidden > 0 && ` ${hidden} ${hidden === 1 ? "is" : "are"} still a draft, so visitors can't see ${hidden === 1 ? "it" : "them"}.`}
          </p>
        )}

        {!data && !error && <p style={{ color: C.muted, fontSize: 14 }}>Loading…</p>}
        {tab === "page" && data && <MainPageForm page={data.page} onSaved={(page) => setData((d) => ({ ...d, page }))} />}
        {data && tab !== "page" && rows.length === 0 && <p style={{ padding: 32, textAlign: "center", color: C.muted, background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, fontSize: 14 }}>Nothing here yet. Use the Add button above.</p>}
        <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 10 }}>
          {rows.map((row, i) => {
            const photo = row.cover_url || row.photo_url;
            const detail = tab === "services" ? row.tagline : [row.group_name, ...row.facts.map((f) => `${f.label}: ${f.value}`)].filter(Boolean).join(" · ");
            return (
              <li key={row.id} className="dev-row" style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: 12 }}>
                <span style={{ width: 72, height: 54, flexShrink: 0, borderRadius: 8, overflow: "hidden", background: "var(--bk-track)", display: "grid", placeItems: "center", color: C.muted }}>
                  {photo ? <img src={photo} alt="" loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <ImageIcon size={18} aria-label="No photo yet" />}
                </span>
                <div className="dev-row-main" style={{ flex: 1, minWidth: 0 }}>
                  <strong style={{ fontSize: 15, color: C.navy, overflowWrap: "anywhere" }}>{row.name}</strong>
                  <Status status={row.status} />
                  {detail && <div style={{ fontSize: 13, color: C.muted, marginTop: 3, lineHeight: 1.45 }}>{detail}</div>}
                </div>
                <div className="dev-row-actions" style={{ display: "flex", gap: 6 }}>
                  <MoveButtons index={i} count={rows.length} name={row.name} onMove={move} />
                  <button type="button" style={{ ...btn(), padding: 8, color: C.red }} onClick={() => setDeleting({ kind: tab, row })} aria-label={`Delete ${row.name}`}><Trash2 size={15} /></button>
                  {tab === "services"
                    ? <Link to={`/admin/development/${row.id}`} style={{ ...btn(), textDecoration: "none" }} aria-label={`Edit ${row.name}`}><Pencil size={13} /> Edit</Link>
                    : <button type="button" style={btn()} onClick={() => setEditing(row)} aria-label={`Edit ${row.name}`}><Pencil size={13} /> Edit</button>}
                </div>
              </li>
            );
          })}
        </ul>
      </main>

      {editing && (
        <AttractionDialog attraction={editing} groups={[...new Set((data?.attractions || []).map((a) => a.group_name).filter(Boolean))]} onClose={() => setEditing(null)}
          onSaved={(saved) => {
            setData((d) => ({ ...d, attractions: d.attractions.some((a) => a.id === saved.id) ? d.attractions.map((a) => (a.id === saved.id ? saved : a)) : [...d.attractions, saved] }));
            setEditing(null);
          }} />
      )}
      {deleting && (
        <Dialog title={`Delete ${deleting.row.name}?`} onClose={() => setDeleting(null)}>
          <p style={{ fontSize: 14, lineHeight: 1.5 }}>It will be removed from the website and can't be brought back. To hide it for now, edit it and choose Draft.</p>
          <div className="bk-dialog-footer" style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button type="button" style={btn()} onClick={() => setDeleting(null)}>Keep it</button>
            <button type="button" style={btn("dangerSolid")} disabled={busy} onClick={remove}>{busy ? "Deleting…" : "Delete"}</button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

function Status({ status }) {
  const live = status === "published";
  return <span style={{ marginLeft: 8, fontSize: 12, fontWeight: 700, padding: "2px 8px", borderRadius: 99, whiteSpace: "nowrap", background: live ? "var(--bk-green-bg)" : "var(--bk-amber-bg)", color: live ? "var(--bk-green)" : "var(--bk-amber)" }}>{live ? "Published" : "Draft"}</span>;
}
