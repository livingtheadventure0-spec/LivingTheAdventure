import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { BellRing, CheckCircle2, TreePine, ExternalLink, Inbox, Mail, MessageCircle, Phone, RefreshCw, Search, StickyNote } from "lucide-react";
import API from "../api";
import Navbar from "../components/Navbar/NavBar";
import { btn, errorText, inputStyle } from "../components/adminUi";

/**
 * Enquiries inbox: "Interested" clicks on launched trips, Contact us messages
 * and Development enquiries (school camps, adventure parks…) from the website. Move each one from New to Contacted, then
 * Booked or Closed. A green "Booked" tag appears by itself when the person
 * later pays for a trip.
 */

const C = {
  cream: "var(--bk-cream)", card: "var(--bk-card)", navy: "var(--bk-navy)", ink: "var(--bk-ink)",
  border: "var(--bk-border)", muted: "var(--bk-muted)", soft: "var(--bk-soft)", track: "var(--bk-track)",
  green: "var(--bk-green)", greenBg: "var(--bk-green-bg)", amber: "var(--bk-amber)", amberBg: "var(--bk-amber-bg)",
  red: "var(--bk-red)", redBg: "var(--bk-red-bg)", redBorder: "var(--bk-red-border)", blue: "var(--bk-blue)", blueBg: "var(--bk-blue-bg)",
};

const WEBSITE = "https://www.livingtheadventure.in";
const TABS = [
  { id: "NEW", label: "New" },
  { id: "CONTACTED", label: "Contacted" },
  { id: "BOOKED", label: "Booked" },
  { id: "CLOSED", label: "Closed" },
  { id: "ALL", label: "All" },
];
const KINDS = [
  { id: "ALL", label: "All enquiries" },
  { id: "SERVICE", label: "Development (camps, parks)" },
  { id: "INTEREST", label: "Interested in a trip" },
  { id: "CONTACT", label: "Contact form" },
];
const KIND_PILL = {
  INTEREST: ["blue", BellRing, "Interested"],
  SERVICE: ["green", TreePine, "Development"],
  CONTACT: ["muted", Mail, "Contact form"],
};
const STATUS_TONE = {
  NEW: ["amber", "New"],
  CONTACTED: ["blue", "Contacted"],
  BOOKED: ["green", "Booked"],
  CLOSED: ["muted", "Closed"],
};

function timeAgo(value) {
  if (!value) return "";
  const then = new Date(value).getTime();
  if (Number.isNaN(then)) return "";
  const minutes = Math.max(0, Math.round((Date.now() - then) / 60000));
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} day${days === 1 ? "" : "s"} ago`;
  return new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function waNumber(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  return digits.length === 10 ? `91${digits}` : digits;
}

function waMessage(e) {
  const name = (e.name || "").split(" ")[0];
  const hi = `Hi${name ? ` ${name}` : ""}, this is Living The Adventure.`;
  if (e.kind === "INTEREST") {
    const link = e.event_page_id ? `${WEBSITE}/eventDetails/${e.event_page_id}` : WEBSITE;
    return `${hi}\n\nThanks for your interest in ${e.event_title || "our trip"}. Happy to answer any questions. You can book here: ${link}`;
  }
  if (e.kind === "SERVICE") {
    const what = e.details?.service_slug ? e.subject : "our camps and adventure parks";
    return `${hi}\n\nThanks for your enquiry about ${what}. When is a good time to call you?`;
  }
  return `${hi}\n\nThanks for your message${e.subject ? ` about "${e.subject}"` : ""}.`;
}

export default function EnquiriesPage() {
  const [items, setItems] = useState([]);
  const [counts, setCounts] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  // Opened from the admin search with ?q=...: show all tabs with that search.
  const [searchParams] = useSearchParams();
  const urlQ = searchParams.get("q") || "";
  const [seenQ, setSeenQ] = useState(urlQ);
  const [tab, setTab] = useState(urlQ ? "ALL" : "NEW");
  const [search, setSearch] = useState(urlQ);
  const [kind, setKind] = useState("ALL");
  if (seenQ !== urlQ) {
    setSeenQ(urlQ);
    setSearch(urlQ);
    if (urlQ) setTab("ALL");
  }

  useEffect(() => {
    let cancelled = false;
    API.get("/enquiries")
      .then(({ data }) => {
        if (cancelled) return;
        setItems(data.enquiries || []);
        setCounts(data.counts || {});
        setError("");
      })
      .catch((err) => { if (!cancelled) setError(errorText(err, "Couldn't load enquiries.")); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [reloadKey]);

  const reload = () => { setLoading(true); setReloadKey((k) => k + 1); };

  // Update one card in place after a change, and keep the tab counts right.
  const replace = (updated) => {
    const before = items.find((e) => e.id === updated.id);
    if (before && before.status !== updated.status) {
      setCounts((c) => ({ ...c, [before.status]: Math.max(0, (c[before.status] || 0) - 1), [updated.status]: (c[updated.status] || 0) + 1 }));
    }
    setItems((list) => list.map((e) => (e.id === updated.id ? { ...e, ...updated } : e)));
  };

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items
      .filter((e) => tab === "ALL" || e.status === tab)
      .filter((e) => kind === "ALL" || e.kind === kind)
      .filter((e) => !q || [e.name, e.phone, e.email, e.subject, e.message, e.event_title, e.admin_note, e.details?.organisation, e.details?.city, ...(e.details?.attractions || [])].some((v) => String(v || "").toLowerCase().includes(q)));
  }, [items, tab, search, kind]);

  const total = Object.values(counts).reduce((a, b) => a + b, 0);

  return (
    <div style={{ background: C.cream, minHeight: "100vh", fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif", color: C.ink }}>
      <Navbar />
      <main style={{ padding: "clamp(16px, 3vw, 42px)", maxWidth: 1000, margin: "0 auto" }}>
        <style>{`
          .enq-btn:active { transform: scale(.97) }
          .enq-tabs::-webkit-scrollbar { display: none }
          .enq-spin { animation: enq-spin 1s linear infinite }
          @keyframes enq-spin { to { transform: rotate(360deg) } }
          .enq-msg { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden }
          .enq-msg.open { display: block }
          @media (max-width: 640px) {
            .enq-actions { display: grid !important; grid-template-columns: 1fr 1fr }
            .enq-actions > * { justify-content: center; padding: 11px 10px !important }
            .enq-status { display: grid !important; grid-template-columns: repeat(3, 1fr) }
            .enq-status > * { justify-content: center }
          }
        `}</style>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start", gap: 12, marginBottom: 18 }}>
          <div>
            <h1 style={{ fontSize: "clamp(26px,4vw,38px)", margin: 0, fontWeight: 600 }}>Enquiries</h1>
            <p style={{ color: C.muted, margin: "8px 0 0", fontSize: 13, lineHeight: 1.5, maxWidth: 620 }}>
              "Interested" clicks, Contact us messages and Development enquiries from the website. They're still emailed to you too.
            </p>
          </div>
          <button className="enq-btn" onClick={reload} disabled={loading} style={btn()} aria-label="Refresh">
            <RefreshCw size={15} className={loading ? "enq-spin" : undefined} />
          </button>
        </div>

        {error && <div style={{ padding: 14, marginBottom: 16, background: C.redBg, border: `1px solid ${C.redBorder}`, borderRadius: 10, color: C.red, fontSize: 13 }}>{error}</div>}

        <div role="tablist" className="enq-tabs" style={{ display: "flex", gap: 6, overflowX: "auto", scrollbarWidth: "none", marginBottom: 12 }}>
          {TABS.map((t) => {
            const n = t.id === "ALL" ? total : counts[t.id] || 0;
            const active = tab === t.id;
            return (
              <button key={t.id} role="tab" aria-selected={active} onClick={() => setTab(t.id)}
                style={{ flexShrink: 0, whiteSpace: "nowrap", border: `1px solid ${active ? C.navy : C.border}`, background: active ? "var(--bk-primary)" : C.card, color: active ? C.cream : C.ink, borderRadius: 999, padding: "8px 14px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
                {t.label} {loading ? "" : `(${n})`}
              </button>
            );
          })}
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
        <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Kind of enquiry" style={{ ...inputStyle, width: "auto", flex: "0 1 230px", fontSize: 14 }}>
          {KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
        </select>
        <div style={{ position: "relative", flex: "1 1 240px" }}>
          <Search size={15} style={{ position: "absolute", left: 12, top: 12, color: C.muted }} />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, phone, trip, message…" aria-label="Search enquiries" style={{ ...inputStyle, paddingLeft: 36, fontSize: 14 }} />
        </div>
        </div>

        {loading ? (
          <Empty>Loading enquiries…</Empty>
        ) : shown.length === 0 ? (
          <Empty>
            <Inbox size={28} style={{ color: C.muted, marginBottom: 8 }} />
            {search || kind !== "ALL" ? "Nothing matches." : tab === "NEW" ? "No new enquiries. You're all caught up." : "Nothing here."}
          </Empty>
        ) : (
          <div style={{ display: "grid", gap: 12 }}>
            {shown.map((e) => <EnquiryCard key={e.id} enquiry={e} onUpdated={replace} />)}
          </div>
        )}
      </main>
    </div>
  );
}

function EnquiryCard({ enquiry: e, onUpdated }) {
  const [open, setOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState(e.admin_note || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [tone, statusLabel] = STATUS_TONE[e.status] || ["muted", e.status];
  const interest = e.kind === "INTEREST";
  const service = e.kind === "SERVICE";
  const [kindTone, kindIcon, kindLabel] = KIND_PILL[e.kind] || KIND_PILL.CONTACT;
  const longMessage = (e.message || "").length > 180;

  const save = async (changes) => {
    setBusy(true);
    setError("");
    try {
      const { data } = await API.patch(`/enquiries/${e.id}`, changes);
      onUpdated(data);
      if ("admin_note" in changes) setNoteOpen(false);
    } catch (err) {
      setError(errorText(err, "Couldn't save."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <article style={{ minWidth: 0, background: C.card, border: `1px solid ${C.border}`, borderLeft: `3px solid ${e.status === "NEW" ? "var(--bk-amber)" : C.border}`, borderRadius: 12, padding: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "start" }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", marginBottom: 6 }}>
            <Pill tone={kindTone} icon={kindIcon}>{kindLabel}</Pill>
            <Pill tone={tone}>{statusLabel}</Pill>
            {e.booked_trip && <Pill tone="green" icon={CheckCircle2}>Paid for {e.booked_trip}</Pill>}
          </div>
          <strong style={{ fontSize: 15, color: C.navy, overflowWrap: "anywhere" }}>{e.name || "No name given"}</strong>
          <div style={{ fontSize: 12, color: C.muted, marginTop: 2, overflowWrap: "anywhere" }}>
            {[e.phone, e.email].filter(Boolean).join(" · ") || "No contact details"}
          </div>
        </div>
        <span style={{ fontSize: 11, color: C.muted, whiteSpace: "nowrap" }}>{timeAgo(e.created_at)}</span>
      </div>

      {interest ? (
        <div style={{ marginTop: 10, fontSize: 13, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          Interested in <strong>{e.event_title || "a trip"}</strong>
          {e.event_page_id && (
            <a href={`${WEBSITE}/eventDetails/${e.event_page_id}`} target="_blank" rel="noreferrer" aria-label="Open the trip page" style={{ color: C.blue, display: "inline-flex" }}><ExternalLink size={13} /></a>
          )}
        </div>
      ) : (
        <div style={{ marginTop: 10, background: C.soft, borderRadius: 9, padding: "10px 12px" }}>
          {e.subject && <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 4 }}>{e.subject}</div>}
          {service && <ServiceDetails details={e.details || {}} />}
          <div className={`enq-msg${open ? " open" : ""}`} style={{ fontSize: 13, lineHeight: 1.5, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{e.message}</div>
          {longMessage && (
            <button onClick={() => setOpen((v) => !v)} style={{ border: 0, background: "transparent", color: C.blue, fontSize: 12, fontWeight: 700, padding: "6px 0 0", cursor: "pointer" }}>
              {open ? "Show less" : "Read more"}
            </button>
          )}
        </div>
      )}

      {e.admin_note && !noteOpen && (
        <div style={{ marginTop: 10, fontSize: 12, color: C.ink, display: "flex", gap: 6, alignItems: "start" }}>
          <StickyNote size={13} style={{ color: C.muted, flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
          <span style={{ overflowWrap: "anywhere" }}>{e.admin_note}{e.handled_by ? <span style={{ color: C.muted }}> · {e.handled_by}</span> : null}</span>
        </div>
      )}
      {noteOpen && (
        <div style={{ marginTop: 10 }}>
          <textarea value={note} onChange={(ev) => setNote(ev.target.value)} rows={2} placeholder="e.g. Called, will book for January" aria-label="Note" style={{ ...inputStyle, fontSize: 14, fontFamily: "inherit", resize: "vertical" }} />
          <div style={{ display: "flex", gap: 8, marginTop: 6, justifyContent: "flex-end" }}>
            <button onClick={() => { setNote(e.admin_note || ""); setNoteOpen(false); }} style={btn()}>Cancel</button>
            <button onClick={() => save({ admin_note: note })} disabled={busy} style={btn("primary")}>Save note</button>
          </div>
        </div>
      )}

      <div className="enq-actions" style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14 }}>
        {e.phone && <a className="enq-btn" href={`tel:${e.phone}`} style={{ ...btn(), textDecoration: "none" }}><Phone size={13} /> Call</a>}
        {e.phone && (
          <a className="enq-btn" href={`https://wa.me/${waNumber(e.phone)}?text=${encodeURIComponent(waMessage(e))}`} target="_blank" rel="noreferrer"
            style={{ ...btn(), textDecoration: "none", background: "#1f9d55", color: "#fff", border: 0 }}>
            <MessageCircle size={13} /> WhatsApp
          </a>
        )}
        {e.email && <a className="enq-btn" href={`mailto:${e.email}?subject=${encodeURIComponent(e.subject ? `Re: ${e.subject}` : "Living The Adventure")}`} style={{ ...btn(), textDecoration: "none" }}><Mail size={13} /> Email</a>}
        {!noteOpen && <button className="enq-btn" onClick={() => setNoteOpen(true)} style={btn()}><StickyNote size={13} /> {e.admin_note ? "Edit note" : "Add note"}</button>}
      </div>

      <div style={{ marginTop: 12, paddingTop: 12, borderTop: `1px dashed ${C.border}` }}>
        <div style={{ fontSize: 11, color: C.muted, marginBottom: 6 }}>Move to</div>
        <div className="enq-status" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {["CONTACTED", "BOOKED", "CLOSED"].map((s) => (
            <button key={s} className="enq-btn" disabled={busy || e.status === s} onClick={() => save({ status: s })}
              style={{ ...btn(), padding: "7px 12px", ...(e.status === s ? { background: C.navy, color: C.cream, border: 0 } : {}) }}>
              {STATUS_TONE[s][1]}
            </button>
          ))}
          {e.status !== "NEW" && (
            <button className="enq-btn" disabled={busy} onClick={() => save({ status: "NEW" })} style={{ ...btn(), padding: "7px 12px", border: 0, background: "transparent", color: C.muted }}>Back to New</button>
          )}
        </div>
        {e.booked_trip && e.status !== "BOOKED" && (
          <div style={{ fontSize: 12, color: C.green, marginTop: 8 }}>They paid for {e.booked_trip}. You can move this to Booked.</div>
        )}
        {error && <div style={{ fontSize: 12, color: C.red, marginTop: 8 }}>{error}</div>}
      </div>
    </article>
  );
}

/** What a school, company or landowner filled in on a Development page. */
function ServiceDetails({ details: d }) {
  const rows = [
    ["School or company", d.organisation], ["People", d.people], ["Month", d.month], ["Place", d.city],
    ["Attractions", (d.attractions || []).join(", ")],
  ].filter(([, value]) => value);
  if (!rows.length) return null;
  return (
    <dl style={{ margin: "2px 0 6px", display: "grid", gridTemplateColumns: "auto minmax(0, 1fr)", gap: "4px 14px", fontSize: 13 }}>
      {rows.map(([label, value]) => [
        <dt key={label} style={{ color: C.muted }}>{label}</dt>,
        <dd key={`${label}-value`} style={{ margin: 0, overflowWrap: "anywhere" }}>{value}</dd>,
      ])}
    </dl>
  );
}

function Pill({ tone, icon: Icon, children }) {
  const colors = {
    blue: [C.blueBg, C.blue], green: [C.greenBg, C.green], amber: [C.amberBg, C.amber], muted: [C.track, C.muted],
  }[tone] || [C.track, C.muted];
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, fontWeight: 700, padding: "3px 8px", borderRadius: 999, background: colors[0], color: colors[1], whiteSpace: "nowrap" }}>
      {Icon && <Icon size={11} aria-hidden="true" />}{children}
    </span>
  );
}

function Empty({ children }) {
  return <div style={{ padding: 40, textAlign: "center", color: C.muted, background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, fontSize: 13, display: "flex", flexDirection: "column", alignItems: "center" }}>{children}</div>;
}
