import { useCallback, useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowDown, ArrowUp, ExternalLink, Image as ImageIcon, Pencil, Plus, Trash2 } from "lucide-react";
import API from "../api";
import { Dialog } from "../components/AdminDialog";
import { btn, errorText } from "../components/adminUi";
import { Button, Loading, Nothing, Page, Problem, Tabs, Tag } from "../components/page";
import AttractionDialog from "./AttractionDialog";
import MainPageForm from "./MainPageForm";
import { WEBSITE, moved } from "./helpers";

/**
 * Website > Development: the services on livingtheadventure.in/development
 * (school camp, adventure parks…) and the catalogue of park attractions.
 * Backend: /services and /services/attractions.
 */
export default function DevelopmentPage() {
  const navigate = useNavigate();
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
    <Page narrow title="Development" text="Camps, adventure parks and training on your website. Visitors see only what is published. Changes take about 5 minutes to show."
      actions={<>
        <Button icon={ExternalLink} href={`${WEBSITE}/development`} target="_blank" rel="noreferrer">Open page</Button>
        {tab === "services" && <Button kind="primary" icon={Plus} onClick={() => navigate("/admin/development/new")}>Add service</Button>}
        {tab === "attractions" && <Button kind="primary" icon={Plus} onClick={() => setEditing({})}>Add attraction</Button>}
      </>}>
      <Tabs label="What to edit" className="mb-4" value={tab} onChange={(id) => setParams(id === "services" ? {} : { tab: id }, { replace: true })}
        items={[{ id: "services", label: "Services", count: data?.services.length }, { id: "attractions", label: "Park attractions", count: data?.attractions.length }, { id: "page", label: "Top of the page" }]} />
      <Problem>{error}</Problem>
      {tab === "attractions" && (
        <p className="mb-4 text-sm leading-relaxed text-[#5B6475]">
          This list shows on every service with “Show the park attractions” turned on.{hidden > 0 && ` ${hidden} ${hidden === 1 ? "is" : "are"} still a draft, so visitors can't see ${hidden === 1 ? "it" : "them"}.`}
        </p>
      )}

      {!data && !error && <Loading />}
      {tab === "page" && data && <MainPageForm page={data.page} onSaved={(page) => setData((d) => ({ ...d, page }))} />}
      {data && tab !== "page" && rows.length === 0 && (
        <Nothing title={tab === "services" ? "No services yet" : "No attractions yet"}>{tab === "services" ? "Add one for each thing you offer, like a school camp or an adventure park." : "Add the zipline, climbing wall and other things you build."}</Nothing>
      )}
      {rows.length > 0 && (
        <ul className="divide-y divide-[#EBEFF5] overflow-hidden rounded-2xl border border-[#E3E8F0] bg-white">
          {rows.map((row, i) => {
            const photo = row.cover_url || row.photo_url;
            const detail = tab === "services" ? row.tagline : [row.group_name, ...row.facts.map((f) => `${f.label}: ${f.value}`)].filter(Boolean).join(" · ");
            return (
              <li key={row.id} className="flex flex-wrap items-center gap-3 p-3 sm:flex-nowrap sm:px-4">
                <span className="flex h-14 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#EEF2F6] text-[#5B6475]">
                  {photo ? <img src={photo} alt="" loading="lazy" className="h-full w-full object-cover" /> : <ImageIcon size={18} aria-label="No photo yet" />}
                </span>
                <div className="min-w-0 flex-1 basis-[60%] sm:basis-0">
                  <p className="flex flex-wrap items-center gap-2 font-medium text-[#0F172A]"><span className="min-w-0 break-words">{row.name}</span> <Tag tone={row.status === "published" ? "green" : "amber"}>{row.status === "published" ? "Published" : "Draft"}</Tag></p>
                  {detail && <p className="mt-0.5 text-sm leading-relaxed text-[#5B6475]">{detail}</p>}
                </div>
                <div className="flex w-full justify-end gap-2 sm:w-auto">
                  <Button icon={ArrowUp} disabled={i === 0} onClick={() => move(i, i - 1)} aria-label={`Move ${row.name} up`} />
                  <Button icon={ArrowDown} disabled={i === rows.length - 1} onClick={() => move(i, i + 1)} aria-label={`Move ${row.name} down`} />
                  <Button icon={Trash2} onClick={() => setDeleting({ kind: tab, row })} aria-label={`Delete ${row.name}`} />
                  <Button icon={Pencil} onClick={() => (tab === "services" ? navigate(`/admin/development/${row.id}`) : setEditing(row))} aria-label={`Edit ${row.name}`}>Edit</Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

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
    </Page>
  );
}
