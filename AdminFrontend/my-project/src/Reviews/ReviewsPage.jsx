import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Check, EyeOff, MessageSquareReply, Phone, RefreshCw, Search, Star } from "lucide-react";
import API from "../api";
import Navbar from "../components/Navbar/NavBar";
import { btn, errorText, inputStyle } from "../components/adminUi";
import ReviewEmailsPanel from "./ReviewEmailsPanel";

/**
 * Reviews customers write for trips they went on (website Profile → "Rate this trip").
 * New and edited reviews wait here; only approved ones show on the trip page.
 * Backend: Backend/reviews/api.py
 */

const C = {
  cream: "var(--bk-cream)", card: "var(--bk-card)", navy: "var(--bk-navy)", ink: "var(--bk-ink)",
  border: "var(--bk-border)", muted: "var(--bk-muted)", soft: "var(--bk-soft)", track: "var(--bk-track)",
  green: "var(--bk-green)", greenBg: "var(--bk-green-bg)", amber: "var(--bk-amber)", amberBg: "var(--bk-amber-bg)",
  red: "var(--bk-red)", redBg: "var(--bk-red-bg)", redBorder: "var(--bk-red-border)", blue: "var(--bk-blue)", blueBg: "var(--bk-blue-bg)",
};

const WEBSITE = "https://www.livingtheadventure.in";

const TABS = [
  ["PENDING", "Waiting"],
  ["APPROVED", "On website"],
  ["HIDDEN", "Hidden"],
];
const PILL = {
  PENDING: { label: "Waiting", color: C.amber, bg: C.amberBg },
  APPROVED: { label: "On website", color: C.green, bg: C.greenBg },
  HIDDEN: { label: "Hidden", color: C.muted, bg: C.track },
};

function when(value) {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function Stars({ value }) {
  return (
    <span style={{ display: "inline-flex", gap: 2 }} aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => <Star key={n} size={15} fill={n <= value ? "#F5B301" : "none"} color={n <= value ? "#F5B301" : "var(--bk-border)"} />)}
    </span>
  );
}

export default function ReviewsPage() {
  const [data, setData] = useState({ reviews: [], counts: {}, average: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [tab, setTab] = useState("PENDING");
  const [search, setSearch] = useState("");

  useEffect(() => {
    let cancelled = false;
    API.get("/reviews/admin")
      .then(({ data: d }) => {
        if (cancelled) return;
        // An unexpected answer must not blank the page.
        setData({ reviews: Array.isArray(d?.reviews) ? d.reviews : [], counts: d?.counts || {}, average: d?.average ?? null });
        setError("");
      })
      .catch((err) => { if (!cancelled) setError(errorText(err, "Couldn't load reviews.")); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [reloadKey]);

  const reload = () => { setLoading(true); setReloadKey((k) => k + 1); };

  const replace = (updated) => setData((d) => {
    const old = d.reviews.find((r) => r.id === updated.id);
    const counts = { ...d.counts };
    if (old && old.status !== updated.status) {
      counts[old.status] = (counts[old.status] || 1) - 1;
      counts[updated.status] = (counts[updated.status] || 0) + 1;
    }
    return { ...d, counts, reviews: d.reviews.map((r) => (r.id === updated.id ? updated : r)) };
  });

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.reviews
      .filter((r) => r.status === tab)
      .filter((r) => !q || [r.full_name, r.name, r.phone, r.event_title, r.text].some((v) => String(v || "").toLowerCase().includes(q)));
  }, [data.reviews, tab, search]);

  return (
    <div style={{ background: C.cream, minHeight: "100vh", fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif", color: C.ink }}>
      <Navbar />
      <main style={{ padding: "clamp(16px, 3vw, 42px)", maxWidth: 1100, margin: "0 auto" }}>
        <style>{`
          .rv-btn:active { transform: scale(.97) }
          .rv-spin { animation: rv-spin 1s linear infinite }
          @keyframes rv-spin { to { transform: rotate(360deg) } }
          @media (max-width: 640px) {
            .rv-actions { display: grid !important; grid-template-columns: 1fr 1fr }
            .rv-actions > * { justify-content: center; padding: 11px 10px !important }
            .rv-tabs { width: 100%; display: grid !important; grid-template-columns: repeat(3, minmax(0, 1fr)) }
            .rv-tabs > button { padding: 9px 4px !important }
          }
        `}</style>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start", gap: 12, marginBottom: 18 }}>
          <div style={{ minWidth: 0 }}>
            <h1 style={{ fontSize: "clamp(26px,4vw,38px)", margin: 0, fontWeight: 600 }}>Reviews</h1>
            <p style={{ color: C.muted, margin: "8px 0 0", fontSize: 13, lineHeight: 1.5, maxWidth: 620 }}>
              What travellers wrote after their trip. Only reviews you put on the website show on the trip page.
              {data.average ? <> Average on the website: <strong style={{ color: C.ink }}>{data.average} ★</strong></> : null}
            </p>
          </div>
          <button className="rv-btn" onClick={reload} disabled={loading} style={btn()} aria-label="Refresh">
            <RefreshCw size={15} className={loading ? "rv-spin" : undefined} />
          </button>
        </div>

        {error && <div style={{ padding: 14, marginBottom: 16, background: C.redBg, border: `1px solid ${C.redBorder}`, borderRadius: 10, color: C.red, fontSize: 13 }}>{error}</div>}

        <ReviewEmailsPanel />

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 16 }}>
          <div role="tablist" className="rv-tabs" style={{ display: "flex", gap: 6 }}>
            {TABS.map(([id, label]) => (
              <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
                style={{ border: `1px solid ${tab === id ? C.navy : C.border}`, background: tab === id ? "var(--bk-primary)" : C.card, color: tab === id ? C.cream : C.ink, borderRadius: 999, padding: "8px 14px", fontSize: 12, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}>
                {label} {data.counts?.[id] || 0}
              </button>
            ))}
          </div>
          <div style={{ position: "relative", flex: "1 1 220px", minWidth: 0 }}>
            <Search size={15} style={{ position: "absolute", left: 12, top: 13, color: C.muted }} />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, phone, trip or words" aria-label="Search reviews" style={{ ...inputStyle, paddingLeft: 36, fontSize: 16 }} />
          </div>
        </div>

        {loading && data.reviews.length === 0 ? (
          <Empty>Loading reviews…</Empty>
        ) : shown.length === 0 ? (
          <Empty>
            {search ? "No review matches your search." : tab === "PENDING" ? "Nothing waiting. New reviews appear here." : tab === "APPROVED" ? "No reviews on the website yet." : "No hidden reviews."}
          </Empty>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 14 }}>
            {shown.map((r) => <ReviewCard key={r.id} review={r} onChanged={replace} />)}
          </div>
        )}
      </main>
    </div>
  );
}

function ReviewCard({ review: r, onChanged }) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [replying, setReplying] = useState(false);
  const [reply, setReply] = useState(r.reply || "");
  const pill = PILL[r.status] || PILL.PENDING;

  const send = async (body, what) => {
    setBusy(what);
    setError("");
    try {
      const { data } = await API.patch(`/reviews/admin/${r.id}`, body);
      onChanged(data);
      if (what === "reply") setReplying(false);
    } catch (err) {
      setError(errorText(err, "Couldn't save."));
    } finally {
      setBusy("");
    }
  };

  return (
    <article style={{ minWidth: 0, background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", gap: 10, alignItems: "start", flexWrap: "wrap" }}>
        <div style={{ minWidth: 0, flex: "1 1 260px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <Stars value={r.rating} />
            <span style={{ fontSize: 11, fontWeight: 700, padding: "3px 9px", borderRadius: 999, background: pill.bg, color: pill.color }}>{pill.label}</span>
          </div>
          <div style={{ fontSize: 15, fontWeight: 700, color: C.navy, marginTop: 8, overflowWrap: "anywhere" }}>
            {r.event_page_id ? <a href={`${WEBSITE}/eventDetails/${r.event_page_id}#reviews`} target="_blank" rel="noreferrer" style={{ color: "inherit" }}>{r.event_title}</a> : r.event_title}
          </div>
          <div style={{ fontSize: 12, color: C.muted, marginTop: 3 }}>
            <Link to={`/admin/users/${r.user_id}`} style={{ color: C.blue, fontWeight: 700 }}>{r.full_name || r.name}</Link>
            {" "}· shown as “{r.name}” · trip {when(r.trip_start)} · written {when(r.updated_at || r.created_at)}
          </div>
        </div>
        {r.phone && (
          <a href={`tel:${r.phone}`} style={{ ...btn(), textDecoration: "none" }} aria-label={`Call ${r.full_name || r.name}`}><Phone size={13} /> <span>{r.phone}</span></a>
        )}
      </div>

      {r.text ? (
        <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, whiteSpace: "pre-line", overflowWrap: "anywhere" }}>{r.text}</p>
      ) : (
        <p style={{ margin: 0, fontSize: 13, color: C.muted }}>Stars only, no words.</p>
      )}

      {r.photos?.length > 0 && (
        <div style={{ display: "flex", gap: 8, overflowX: "auto" }}>
          {r.photos.map((p, i) => (
            <a key={p.url} href={p.url} target="_blank" rel="noreferrer" aria-label={`Open photo ${i + 1}`} style={{ flexShrink: 0, width: 92, height: 92, borderRadius: 10, overflow: "hidden", background: C.soft, border: `1px solid ${C.border}` }}>
              <img src={p.webp || p.url} alt="" loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
            </a>
          ))}
        </div>
      )}

      {r.reply && !replying && (
        <div style={{ background: C.soft, borderLeft: `3px solid ${C.navy}`, borderRadius: 8, padding: "10px 12px" }}>
          <div style={{ fontSize: 11, color: C.muted, marginBottom: 4 }}>Your reply{r.replied_by ? ` · ${r.replied_by}` : ""}</div>
          <div style={{ fontSize: 13, whiteSpace: "pre-line", overflowWrap: "anywhere" }}>{r.reply}</div>
        </div>
      )}

      {replying && (
        <div>
          <textarea value={reply} onChange={(e) => setReply(e.target.value)} rows={3} maxLength={2000} autoFocus
            placeholder="e.g. Thank you, Priya! So glad you loved the sunrise. See you on the next trek."
            style={{ ...inputStyle, fontSize: 16, resize: "vertical", fontFamily: "inherit" }} />
          <div style={{ fontSize: 11, color: C.muted, marginTop: 4 }}>Shown under the review on the website. Leave it empty to remove the reply.</div>
          <div style={{ display: "flex", gap: 8, marginTop: 8, justifyContent: "flex-end" }}>
            <button className="rv-btn" onClick={() => { setReplying(false); setReply(r.reply || ""); }} style={btn()}>Cancel</button>
            <button className="rv-btn" onClick={() => send({ reply }, "reply")} disabled={busy === "reply"} style={btn("primary")}>{busy === "reply" ? "Saving…" : "Save reply"}</button>
          </div>
        </div>
      )}

      {error && <div style={{ fontSize: 12, color: C.red }}>{error}</div>}

      {!replying && (
        <div className="rv-actions" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {r.status !== "APPROVED" && (
            <button className="rv-btn" onClick={() => send({ status: "APPROVED" }, "status")} disabled={!!busy} style={{ ...btn(), background: "#1f9d55", color: "#fff", border: 0 }}>
              <Check size={14} /> Put on website
            </button>
          )}
          {r.status !== "HIDDEN" && (
            <button className="rv-btn" onClick={() => send({ status: "HIDDEN" }, "status")} disabled={!!busy} style={btn()}>
              <EyeOff size={14} /> Hide
            </button>
          )}
          <button className="rv-btn" onClick={() => setReplying(true)} style={btn()}>
            <MessageSquareReply size={14} /> {r.reply ? "Edit reply" : "Reply"}
          </button>
        </div>
      )}
    </article>
  );
}

function Empty({ children }) {
  return <div style={{ padding: 40, textAlign: "center", color: C.muted, background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, fontSize: 13 }}>{children}</div>;
}
