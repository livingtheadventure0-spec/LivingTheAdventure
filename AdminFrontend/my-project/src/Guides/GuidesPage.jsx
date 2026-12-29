import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle, Award, CalendarDays, CalendarPlus, MessageCircle, Pencil, Phone, Plus, RefreshCw, Search, Trash2, UserRound, X,
} from "lucide-react";
import API from "../api";
import Navbar from "../components/Navbar/NavBar";
import { Dialog, Field } from "../components/AdminDialog";
import { btn, errorText, inputStyle } from "../components/adminUi";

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

function waNumber(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  return digits.length === 10 ? `91${digits}` : digits;
}

export default function GuidesPage() {
  const [guides, setGuides] = useState([]);
  const [departures, setDepartures] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [search, setSearch] = useState("");
  const [show, setShow] = useState("active");
  const [editing, setEditing] = useState(null); // null = closed, {} = new guide, guide = edit
  const [assigning, setAssigning] = useState(null); // { guide } or { departure }

  useEffect(() => {
    let cancelled = false;
    API.get("/guides")
      .then(({ data }) => {
        if (cancelled) return;
        setGuides(data.guides || []);
        setDepartures(data.departures || []);
        setError("");
      })
      .catch((err) => { if (!cancelled) setError(errorText(err, "Couldn't load coordinators.")); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [reloadKey]);

  const reload = () => { setLoading(true); setReloadKey((k) => k + 1); };

  const counts = useMemo(() => ({
    active: guides.filter((g) => g.is_active).length,
    off: guides.filter((g) => !g.is_active).length,
  }), [guides]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return guides
      .filter((g) => (show === "active" ? g.is_active : !g.is_active))
      .filter((g) => !q || [g.name, g.phone, g.role, g.certifications].some((v) => String(v || "").toLowerCase().includes(q)));
  }, [guides, search, show]);

  const noLeader = departures.filter((d) => !d.has_leader);
  const clashCount = guides.filter((g) => g.upcoming.some((u) => u.clash)).length;

  return (
    <div style={{ background: C.cream, minHeight: "100vh", fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif", color: C.ink }}>
      <Navbar />
      <main style={{ padding: "clamp(16px, 3vw, 42px)", maxWidth: 1200, margin: "0 auto" }}>
        <style>{`
          .guides-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(320px, 100%), 1fr)); gap: 14px }
          .guide-btn:active { transform: scale(.97) }
          .guides-spin { animation: guides-spin 1s linear infinite }
          @keyframes guides-spin { to { transform: rotate(360deg) } }
          @media (max-width: 640px) {
            .guides-grid { grid-template-columns: 1fr }
            .guides-hide-sm { display: none }
            .guide-actions { display: grid !important; grid-template-columns: 1fr 1fr }
            .guide-actions > * { justify-content: center; padding: 11px 10px !important }
          }
        `}</style>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start", gap: 12, marginBottom: 18 }}>
          <div>
            <h1 style={{ fontSize: "clamp(26px,4vw,38px)", margin: 0, fontWeight: 600 }}>Coordinators</h1>
            <p style={{ color: C.muted, margin: "8px 0 0", fontSize: 13, lineHeight: 1.5, maxWidth: 620 }}>
              Your trip coordinators and team. Put them on trips here or in the <Link to="/admin/trips" style={{ color: C.blue }}>Trip calendar</Link>.
            </p>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="guide-btn" onClick={reload} disabled={loading} style={btn()} aria-label="Refresh">
              <RefreshCw size={15} className={loading ? "guides-spin" : undefined} />
            </button>
            <button className="guide-btn" onClick={() => setEditing({})} style={{ ...btn("primary"), padding: "9px 14px" }}>
              <Plus size={15} /> Add<span className="guides-hide-sm">&nbsp;coordinator</span>
            </button>
          </div>
        </div>

        {error && <div style={{ padding: 14, marginBottom: 16, background: C.redBg, border: `1px solid ${C.redBorder}`, borderRadius: 10, color: C.red, fontSize: 13 }}>{error}</div>}

        {!loading && (noLeader.length > 0 || clashCount > 0) && (
          <section style={{ display: "grid", gap: 10, marginBottom: 18 }}>
            {clashCount > 0 && (
              <Notice tone="red" icon={AlertTriangle}>
                {clashCount === 1 ? "1 coordinator is" : `${clashCount} coordinators are`} on two trips at the same time. Look for the red trips below.
              </Notice>
            )}
            {noLeader.length > 0 && (
              <Notice tone="amber" icon={CalendarDays}>
                <div style={{ fontWeight: 700, marginBottom: 8 }}>
                  {noLeader.length === 1 ? "1 upcoming trip has" : `${noLeader.length} upcoming trips have`} no coordinator yet
                </div>
                <div style={{ display: "grid", gap: 6 }}>
                  {noLeader.slice(0, 5).map((d) => (
                    <div key={d.schedule_id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                      <span style={{ fontSize: 13, minWidth: 0 }}>{d.event_title} · <strong>{dateOnly(d.start_datetime)}</strong></span>
                      <button className="guide-btn" onClick={() => setAssigning({ departure: d })} style={btn()}>
                        <CalendarPlus size={13} /> Choose coordinator
                      </button>
                    </div>
                  ))}
                  {noLeader.length > 5 && <span style={{ fontSize: 12 }}>…and {noLeader.length - 5} more in the Trip calendar.</span>}
                </div>
              </Notice>
            )}
          </section>
        )}

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 16 }}>
          <div style={{ position: "relative", flex: "1 1 240px" }}>
            <Search size={15} style={{ position: "absolute", left: 12, top: 12, color: C.muted }} />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, phone, skill…" aria-label="Search coordinators" style={{ ...inputStyle, paddingLeft: 36, fontSize: 14 }} />
          </div>
          <div role="tablist" style={{ display: "flex", gap: 6 }}>
            {[["active", `Active (${counts.active})`], ["off", `Turned off (${counts.off})`]].map(([id, label]) => (
              <button key={id} role="tab" aria-selected={show === id} onClick={() => setShow(id)}
                style={{ border: `1px solid ${show === id ? C.navy : C.border}`, background: show === id ? "var(--bk-primary)" : C.card, color: show === id ? C.cream : C.ink, borderRadius: 999, padding: "8px 14px", fontSize: 12, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}>
                {label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <Empty>Loading coordinators…</Empty>
        ) : shown.length === 0 ? (
          <Empty>
            {guides.length === 0 ? (
              <>
                <UserRound size={28} style={{ color: C.muted }} />
                <div style={{ fontWeight: 700, color: C.ink, margin: "10px 0 4px" }}>No coordinators yet</div>
                <div>Add your coordinators so you can put them on trips.</div>
                <button onClick={() => setEditing({})} style={{ ...btn("primary"), marginTop: 14 }}><Plus size={14} /> Add coordinator</button>
              </>
            ) : search ? "No coordinator matches your search." : show === "off" ? "No coordinators are turned off." : "No active coordinators."}
          </Empty>
        ) : (
          <div className="guides-grid">
            {shown.map((g) => (
              <GuideCard key={g.id} guide={g} onEdit={() => setEditing(g)} onAssign={() => setAssigning({ guide: g })} onChanged={reload} />
            ))}
          </div>
        )}
      </main>

      {editing && <GuideForm guide={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
      {assigning && (
        <AssignDialog
          guides={guides.filter((g) => g.is_active)}
          departures={departures}
          start={assigning}
          onClose={() => setAssigning(null)}
          onSaved={() => { setAssigning(null); reload(); }}
        />
      )}
    </div>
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
      setBusy("");
    }
  };

  return (
    <article style={{ minWidth: 0, background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, padding: 16, display: "flex", flexDirection: "column", gap: 12, opacity: g.is_active ? 1 : 0.7 }}>
      <div style={{ display: "flex", gap: 12, alignItems: "start" }}>
        <div aria-hidden="true" style={{ width: 42, height: 42, borderRadius: 999, background: C.blueBg, color: C.blue, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, flexShrink: 0 }}>
          {g.name.trim().split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase()}
        </div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <strong style={{ fontSize: 15, color: C.navy, overflowWrap: "anywhere" }}>{g.name}</strong>
            {g.role && <Pill>{g.role}</Pill>}
            {!g.is_active && <Pill tone="muted">Turned off</Pill>}
          </div>
          <div style={{ fontSize: 12, color: C.muted, marginTop: 3 }}>{g.phone}</div>
          <div style={{ fontSize: 12, color: C.muted, marginTop: 3 }}>
            {g.trips_led > 0 ? `${g.trips_led} trip${g.trips_led === 1 ? "" : "s"} led · last ${dateOnly(g.last_trip)}` : "No past trips yet"}
          </div>
        </div>
        <button onClick={onEdit} aria-label={`Edit ${g.name}`} style={{ ...btn(), padding: 8 }}><Pencil size={14} /></button>
      </div>

      {g.certifications && (
        <div style={{ display: "flex", gap: 6, alignItems: "start", fontSize: 12, color: C.ink, lineHeight: 1.45 }}>
          <Award size={14} style={{ color: C.blue, flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
          <span>{g.certifications}</span>
        </div>
      )}

      <div>
        <div style={{ fontSize: 11, color: C.muted, marginBottom: 6 }}>Upcoming trips</div>
        {g.upcoming.length === 0 ? (
          <div style={{ fontSize: 12, color: C.muted }}>Not on any upcoming trip.</div>
        ) : (
          <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 6 }}>
            {g.upcoming.map((t) => (
              <li key={t.schedule_id} style={{ minWidth: 0, display: "flex", alignItems: "center", gap: 8, padding: "8px 10px", borderRadius: 9, background: t.clash ? C.redBg : C.soft, border: `1px solid ${t.clash ? C.redBorder : "transparent"}` }}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 13, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.event_title}</div>
                  <div style={{ fontSize: 11, color: t.clash ? C.red : C.muted, marginTop: 2 }}>
                    {dateOnly(t.start_datetime)} · {t.slot === "main" ? "Main coordinator" : "Co-coordinator"}{t.clash ? " · Same time as another trip" : ""}
                  </div>
                </div>
                <button onClick={() => remove(t)} disabled={busy === t.schedule_id} aria-label={`Take ${g.name} off ${t.event_title}`} title="Take off this trip"
                  style={{ border: 0, background: "transparent", color: C.muted, cursor: "pointer", padding: 6, borderRadius: 6 }}>
                  <X size={15} />
                </button>
              </li>
            ))}
          </ul>
        )}
        {error && <div style={{ fontSize: 12, color: C.red, marginTop: 6 }}>{error}</div>}
      </div>

      <div className="guide-actions" style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: "auto" }}>
        <a className="guide-btn" href={`tel:${g.phone}`} style={{ ...btn(), textDecoration: "none" }}><Phone size={13} /> Call</a>
        <a className="guide-btn" href={`https://wa.me/${waNumber(g.phone)}`} target="_blank" rel="noreferrer" style={{ ...btn(), textDecoration: "none", background: "#1f9d55", color: "#fff", border: 0 }}><MessageCircle size={13} /> WhatsApp</a>
        {g.is_active && (
          <button className="guide-btn" onClick={onAssign} style={{ ...btn(), gridColumn: "1 / -1" }}><CalendarPlus size={13} /> Put on a trip</button>
        )}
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
          <legend style={{ fontSize: 11, color: C.muted, marginBottom: 6, padding: 0 }}>As</legend>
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

function Pill({ children, tone }) {
  const muted = tone === "muted";
  return <span style={{ fontSize: 11, fontWeight: 700, padding: "3px 8px", borderRadius: 999, background: muted ? C.track : C.blueBg, color: muted ? C.muted : C.blue, whiteSpace: "nowrap" }}>{children}</span>;
}

function Notice({ tone, icon: Icon, children }) {
  const red = tone === "red";
  return (
    <div style={{ display: "flex", gap: 10, alignItems: "start", padding: 14, borderRadius: 12, background: red ? C.redBg : C.amberBg, color: red ? C.red : C.amber, border: `1px solid ${red ? C.redBorder : "transparent"}`, fontSize: 13 }}>
      <Icon size={16} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
      <div style={{ minWidth: 0, flex: 1, color: C.ink }}>{children}</div>
    </div>
  );
}

function Empty({ children }) {
  return <div style={{ padding: 40, textAlign: "center", color: C.muted, background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, fontSize: 13, display: "flex", flexDirection: "column", alignItems: "center" }}>{children}</div>;
}
