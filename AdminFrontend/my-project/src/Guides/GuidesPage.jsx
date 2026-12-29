import { useState } from "react";
import { Link } from "react-router-dom";
import { CalendarPlus, MessageCircle, Pencil, Phone, Plus, Trash2, X } from "lucide-react";
import API from "../api";
import { plural } from "../Dashboard/numbers";
import { Dialog, Field } from "../components/AdminDialog";
import { btn, errorText, inputStyle } from "../components/adminUi";
import { whatsappLink } from "../components/contact";
import { Button, Loading, Nothing, Page, Problem, SearchBox, Tabs, Tag } from "../components/page";
import useLoad from "../hooks/useLoad";

/**
 * Coordinators: the people who lead trips. Each coordinator shows the upcoming trips
 * they lead (from the Trip calendar's coordinator details), how many trips
 * they've led, and a warning when two of their trips overlap.
 */

const C = {
  cream: "var(--bk-cream)", card: "var(--bk-card)", navy: "var(--bk-navy)", ink: "var(--bk-ink)",
  border: "var(--bk-border)", muted: "var(--bk-muted)", soft: "var(--bk-soft)", track: "var(--bk-track)",
  green: "var(--bk-green)", greenBg: "var(--bk-green-bg)", amber: "var(--bk-amber)", amberBg: "var(--bk-amber-bg)",
  red: "var(--bk-red)", redBg: "var(--bk-red-bg)", redBorder: "var(--bk-red-border)", blue: "var(--bk-blue)", blueBg: "var(--bk-blue-bg)",
};

const ROLES = ["Trek leader", "Coordinator", "Climbing instructor", "Support staff", "Driver"];
const EMPTY = { name: "", phone: "", role: "Trek leader", email: "", certifications: "", emergency_contact: "", notes: "", is_active: true };

function dateOnly(value) {
  if (!value) return "Date not set";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

const loadGuides = () => API.get("/guides").then(({ data }) => ({ guides: data.guides || [], departures: data.departures || [] }));
const FIRST = 5; // trips without a coordinator shown before "Show all"

export default function GuidesPage() {
  const { data, loading, error, reload } = useLoad(loadGuides, "Couldn't load coordinators.");
  const guides = data?.guides || [];
  const departures = data?.departures || [];
  const [search, setSearch] = useState("");
  const [show, setShow] = useState("active");
  const [allTrips, setAllTrips] = useState(false);
  const [editing, setEditing] = useState(null); // null = closed, {} = new guide, guide = edit
  const [assigning, setAssigning] = useState(null); // { guide } or { departure }

  const q = search.trim().toLowerCase();
  const inTab = (g, tab) => (tab === "active") === g.is_active;
  const shown = guides.filter((g) => inTab(g, show) && (!q || [g.name, g.phone, g.role, g.certifications].some((v) => String(v || "").toLowerCase().includes(q))));
  const noLeader = departures.filter((d) => !d.has_leader);
  const clashes = guides.filter((g) => g.upcoming.some((u) => u.clash)).length;

  return (
    <Page narrow title="Coordinators" text={<>The people who lead your trips. Put them on trips here or in the <Link to="/admin/trips" className="font-medium text-[#1E4FB4] hover:underline">Trip calendar</Link>.</>} onRefresh={reload} loading={loading}
      actions={data && <Button kind="primary" icon={Plus} onClick={() => setEditing({})}>Add coordinator</Button>}>
      <Problem>{error}</Problem>
      {clashes > 0 && <Problem>{plural(clashes, "coordinator")} {clashes === 1 ? "is" : "are"} on two trips at the same time. Look for the red trips below.</Problem>}

      {noLeader.length > 0 && (
        <section aria-labelledby="no-leader" className="mb-6 overflow-hidden rounded-2xl border border-[#E3E8F0] bg-white">
          <h2 id="no-leader" className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-4 text-base font-semibold text-[#0F172A]">Trips with no coordinator <Tag tone="amber">{noLeader.length} to fill</Tag></h2>
          <ul className="divide-y divide-[#EBEFF5] border-t border-[#EBEFF5]">
            {(allTrips ? noLeader : noLeader.slice(0, FIRST)).map((d) => (
              <li key={d.schedule_id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                <div className="min-w-0 flex-1 basis-48">
                  <p className="break-words text-sm font-semibold text-[#0F172A]">{d.event_title}</p>
                  <p className="mt-0.5 text-sm text-[#5B6475]">{dateOnly(d.start_datetime)}</p>
                </div>
                <Button icon={CalendarPlus} onClick={() => setAssigning({ departure: d })}>Choose coordinator</Button>
              </li>
            ))}
          </ul>
          {noLeader.length > FIRST && <button type="button" onClick={() => setAllTrips((v) => !v)} className="w-full border-t border-[#EBEFF5] py-3.5 text-sm font-medium text-[#1E4FB4] hover:bg-[#F8FAFD]">{allTrips ? "Show fewer" : `Show all ${noLeader.length} trips`}</button>}
        </section>
      )}

      {!data ? loading && <Loading /> : guides.length === 0 ? (
        <Nothing title="No coordinators yet">Add your coordinators so you can put them on trips.</Nothing>
      ) : (
        <>
          <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center">
            <Tabs value={show} onChange={setShow} items={[["active", "Active"], ["off", "Turned off"]].map(([id, label]) => ({ id, label, count: guides.filter((g) => inTab(g, id)).length }))} />
            <SearchBox className="flex-1" label="Search coordinators" value={search} onChange={setSearch} placeholder="Search name, phone or skill" />
          </div>
          {shown.length === 0
            ? <Nothing title={search ? "No coordinator matches your search" : show === "off" ? "Nobody is turned off" : "No active coordinators"} />
            : <div className="grid items-start gap-4 md:grid-cols-2">{shown.map((g) => <GuideCard key={g.id} guide={g} onEdit={() => setEditing(g)} onAssign={() => setAssigning({ guide: g })} onChanged={reload} />)}</div>}
        </>
      )}

      {editing && <GuideForm guide={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
      {assigning && <AssignDialog guides={guides.filter((g) => g.is_active)} departures={departures} start={assigning} onClose={() => setAssigning(null)} onSaved={() => { setAssigning(null); reload(); }} />}
    </Page>
  );
}

function GuideCard({ guide: g, onEdit, onAssign, onChanged }) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const remove = async (trip) => {
    setBusy(trip.schedule_id);
    setError("");
    try {
      await API.post(`/guides/${g.id}/unassign`, { schedule_id: trip.schedule_id });
      onChanged();
    } catch (err) {
      setError(errorText(err, "Couldn't remove."));
    }
    setBusy("");
  };

  return (
    <article className="min-w-0 rounded-2xl border border-[#E3E8F0] bg-white p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="break-words text-base font-semibold text-[#0F172A]">{g.name}</h2>
          <p className="mt-0.5 text-sm text-[#5B6475]">{[g.role, g.phone].filter(Boolean).join(" · ")}</p>
          <p className="mt-0.5 text-sm text-[#5B6475]">{g.trips_led > 0 ? `${plural(g.trips_led, "trip")} led, last on ${dateOnly(g.last_trip)}` : "No past trips yet"}</p>
        </div>
        <Button icon={Pencil} onClick={onEdit} aria-label={`Edit ${g.name}`} />
      </div>
      {g.certifications && <p className="mt-3 break-words text-sm text-[#0F172A]"><span className="text-[#5B6475]">Skills: </span>{g.certifications}</p>}

      {g.upcoming.length === 0 ? <p className="mt-3 text-sm text-[#5B6475]">Not on any upcoming trip.</p> : (
        <ul aria-label="Upcoming trips" className="mt-4 space-y-2">
          {g.upcoming.map((t) => (
            <li key={t.schedule_id} className={`flex items-center gap-2 rounded-xl py-2 pl-4 pr-1.5 ${t.clash ? "bg-[#FDECEA]" : "bg-[#F8FAFD]"}`}>
              <div className="min-w-0 flex-1 text-sm">
                <p className="break-words font-medium text-[#0F172A]">{t.event_title}</p>
                <p className={t.clash ? "text-[#B42318]" : "text-[#5B6475]"}>{dateOnly(t.start_datetime)} · {t.slot === "main" ? "main coordinator" : "co-coordinator"}{t.clash ? " · same time as another trip" : ""}</p>
              </div>
              <button type="button" onClick={() => remove(t)} disabled={busy === t.schedule_id} aria-label={`Take ${g.name} off ${t.event_title}`} title="Take off this trip" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#5B6475] hover:text-[#B42318] disabled:opacity-50"><X size={16} aria-hidden="true" /></button>
            </li>
          ))}
        </ul>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-[#B42318]">{error}</p>}

      <div className="mt-4 flex flex-wrap gap-2">
        {g.is_active && <Button icon={CalendarPlus} onClick={onAssign}>Put on a trip</Button>}
        <Button icon={Phone} href={`tel:${g.phone}`}>Call</Button>
        <Button kind="whatsapp" icon={MessageCircle} href={whatsappLink(g.phone)} target="_blank" rel="noreferrer">WhatsApp</Button>
      </div>
    </article>
  );
}

function GuideForm({ guide, onClose, onSaved }) {
  const isNew = !guide.id;
  const [form, setForm] = useState(() => ({ ...EMPTY, ...Object.fromEntries(Object.entries(guide).filter(([k]) => k in EMPTY).map(([k, v]) => [k, v ?? EMPTY[k]])) }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      if (isNew) await API.post("/guides", form);
      else await API.put(`/guides/${guide.id}`, form);
      onSaved();
    } catch (err) {
      setError(errorText(err, "Couldn't save."));
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await API.delete(`/guides/${guide.id}`);
      onSaved();
    } catch (err) {
      setError(errorText(err, "Couldn't remove."));
      setBusy(false);
    }
  };

  const roleOptions = ROLES.includes(form.role) || !form.role ? ROLES : [form.role, ...ROLES];

  return (
    <Dialog title={isNew ? "Add coordinator" : `Edit ${guide.name}`} onClose={onClose} wide>
      <div className="offline-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 6 }}>
        <Field label="Name"><input value={form.name} onChange={(e) => set("name", e.target.value)} style={inputStyle} /></Field>
        <Field label="Mobile number"><input value={form.phone} onChange={(e) => set("phone", e.target.value)} inputMode="tel" placeholder="10-digit number" style={inputStyle} /></Field>
        <Field label="Role">
          <select value={form.role || ""} onChange={(e) => set("role", e.target.value)} style={inputStyle}>
            {roleOptions.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </Field>
        <Field label="Email (optional)"><input type="email" value={form.email} onChange={(e) => set("email", e.target.value)} style={inputStyle} /></Field>
        <Field label="Certificates and skills (optional)" full>
          <input value={form.certifications} onChange={(e) => set("certifications", e.target.value)} placeholder="e.g. BMC from HMI, Wilderness First Aid, rope rescue" style={inputStyle} />
        </Field>
        <Field label="Emergency contact (optional)" full>
          <input value={form.emergency_contact} onChange={(e) => set("emergency_contact", e.target.value)} placeholder="Name and phone" style={inputStyle} />
        </Field>
        <Field label="Notes (optional)" full>
          <textarea value={form.notes} onChange={(e) => set("notes", e.target.value)} rows={3} placeholder="Languages, routes they know, availability…" style={{ ...inputStyle, resize: "vertical", fontFamily: "inherit" }} />
        </Field>
      </div>

      {!isNew && (
        <label style={{ display: "flex", gap: 10, alignItems: "start", fontSize: 13, marginTop: 14 }}>
          <input type="checkbox" checked={form.is_active} onChange={(e) => set("is_active", e.target.checked)} style={{ marginTop: 3 }} />
          <span>Active<span style={{ display: "block", fontSize: 11, color: C.muted }}>Turned-off coordinators aren't suggested in the Trip calendar.</span></span>
        </label>
      )}

      {error && <p style={{ fontSize: 12, color: C.red, margin: "12px 0 0" }}>{error}</p>}

      {!isNew && (
        <div style={{ marginTop: 16, paddingTop: 12, borderTop: `1px dashed ${C.border}` }}>
          {confirmDelete ? (
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 12 }}>
              <span style={{ color: C.red }}>Remove {guide.name} from the list? Their past trips keep their name.</span>
              <button onClick={remove} disabled={busy} style={btn("dangerSolid")}>Remove</button>
              <button onClick={() => setConfirmDelete(false)} style={btn()}>Keep</button>
            </div>
          ) : (
            <button onClick={() => setConfirmDelete(true)} style={{ ...btn(), color: C.red, border: 0, background: "transparent", padding: 0 }}><Trash2 size={13} /> Remove coordinator</button>
          )}
        </div>
      )}

      <div className="bk-dialog-footer" style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8 }}>
        <button onClick={onClose} style={btn()}>Close</button>
        <button onClick={save} disabled={busy || !form.name.trim() || !form.phone.trim()} style={btn("primary")}>{busy ? "Saving…" : isNew ? "Add coordinator" : "Save"}</button>
      </div>
      <style>{"@media(max-width:560px){.offline-grid{grid-template-columns:1fr!important}}"}</style>
    </Dialog>
  );
}

/** Put a guide on a departure. Opened from a guide (pick the trip) or from a trip (pick the guide). */
function AssignDialog({ guides, departures, start, onClose, onSaved }) {
  const [guideId, setGuideId] = useState(start.guide ? String(start.guide.id) : "");
  const [scheduleId, setScheduleId] = useState(start.departure ? start.departure.schedule_id : "");
  const [slot, setSlot] = useState("main");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const guide = guides.find((g) => String(g.id) === guideId);
  const departure = departures.find((d) => d.schedule_id === scheduleId);
  const current = departure ? (slot === "main" ? departure.main_name : departure.second_name) : null;
  const replacing = current && guide && current !== guide.name;

  // Does this departure overlap one of the guide's other upcoming trips?
  const overlap = guide && departure && guide.upcoming.find((t) => t.schedule_id !== departure.schedule_id && sameDays(t, departure));

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      await API.post(`/guides/${guideId}/assign`, { schedule_id: scheduleId, slot });
      onSaved();
    } catch (err) {
      setError(errorText(err, "Couldn't save."));
      setBusy(false);
    }
  };

  return (
    <Dialog title="Put a coordinator on a trip" onClose={onClose}>
      <div style={{ display: "grid", gap: 12, marginTop: 6 }}>
        <Field label="Coordinator">
          <select value={guideId} onChange={(e) => setGuideId(e.target.value)} style={inputStyle}>
            <option value="">Choose a coordinator…</option>
            {guides.map((g) => <option key={g.id} value={g.id}>{g.name}{g.role ? ` · ${g.role}` : ""}</option>)}
          </select>
        </Field>
        <Field label="Trip">
          <select value={scheduleId} onChange={(e) => setScheduleId(e.target.value)} style={inputStyle}>
            <option value="">Choose a trip…</option>
            {departures.map((d) => (
              <option key={d.schedule_id} value={d.schedule_id}>
                {dateOnly(d.start_datetime)} · {d.event_title}{d.has_leader ? "" : " (no coordinator)"}
              </option>
            ))}
          </select>
        </Field>
        <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
          <legend style={{ fontSize: 12, color: C.muted, marginBottom: 6, padding: 0 }}>As</legend>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            {[["main", "Main coordinator"], ["second", "Co-coordinator"]].map(([value, label]) => (
              <label key={value} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, padding: "10px 12px", borderRadius: 9, cursor: "pointer", border: `1px solid ${slot === value ? C.blue : C.border}`, background: slot === value ? C.blueBg : "transparent" }}>
                <input type="radio" name="slot" checked={slot === value} onChange={() => setSlot(value)} /> {label}
              </label>
            ))}
          </div>
        </fieldset>
      </div>

      {replacing && <p style={{ fontSize: 12, color: C.amber, background: C.amberBg, padding: 10, borderRadius: 8, margin: "12px 0 0" }}>This replaces {current} as the {slot === "main" ? "main coordinator" : "co-coordinator"}.</p>}
      {overlap && <p style={{ fontSize: 12, color: C.red, background: C.redBg, padding: 10, borderRadius: 8, margin: "12px 0 0" }}>{guide.name} is already on {overlap.event_title} ({dateOnly(overlap.start_datetime)}) at the same time.</p>}
      {error && <p style={{ fontSize: 12, color: C.red, margin: "12px 0 0" }}>{error}</p>}

      <div className="bk-dialog-footer" style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8 }}>
        <button onClick={onClose} style={btn()}>Close</button>
        <button onClick={save} disabled={busy || !guideId || !scheduleId} style={btn("primary")}>{busy ? "Saving…" : "Save"}</button>
      </div>
    </Dialog>
  );
}

function sameDays(a, b) {
  const from = (x) => new Date(x.start_datetime).getTime();
  const to = (x) => new Date(x.end_datetime || x.start_datetime).getTime();
  return from(a) <= to(b) && from(b) <= to(a);
}
