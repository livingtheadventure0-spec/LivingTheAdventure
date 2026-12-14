import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Phone, Send } from "lucide-react";
import API from "../api";
import { btn, C, errorText, inputStyle } from "../components/adminUi";
import { refreshMenuCounts } from "../components/Navbar/useMenuCounts";

/**
 * Chats with travel partners (they write from their dashboard on the website).
 * Opening a chat marks it read. Looks for new messages every 20 seconds while the page is visible.
 */

const REFRESH_MS = 20_000;
const INDIA = "Asia/Kolkata";
const when = (value) => {
  const d = new Date(value);
  const day = (x) => x.toLocaleDateString("en-CA", { timeZone: INDIA });
  const time = d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: INDIA });
  return day(d) === day(new Date()) ? time : `${d.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: INDIA })}, ${time}`;
};

/** Run now and every 20 seconds, only while the page is on screen. */
function usePolling(run) {
  useEffect(() => {
    const tick = () => { if (!document.hidden) run(); };
    run();
    const timer = window.setInterval(tick, REFRESH_MS);
    document.addEventListener("visibilitychange", tick);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", tick); };
  }, [run]);
}

export default function PartnerMessages({ partnerId, onOpen }) {
  const [chats, setChats] = useState(null);
  const [error, setError] = useState("");
  const load = useCallback(() => API.get("/vendors/messages")
    .then(({ data }) => { setChats(data.chats); setError(""); })
    .catch((err) => setError(errorText(err, "Couldn't load the messages."))), []);
  usePolling(load);

  const chat = chats?.find((c) => c.vendor_id === partnerId);
  if (!chats) return <Box>{error || "Loading messages…"}</Box>;
  if (chats.length === 0) return <Box>Add a travel partner first. They can write to you from their dashboard.</Box>;
  return (
    <div className={`partner-chats${chat ? " has-chat" : ""}`} style={{ display: "grid", gridTemplateColumns: "minmax(230px, 320px) minmax(0, 1fr)", background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, overflow: "hidden", height: "max(420px, calc(100dvh - 320px))" }}>
      <ul className="partner-chats-list" style={{ listStyle: "none", margin: 0, padding: 0, overflowY: "auto", borderRight: `1px solid ${C.border}` }}>
        {chats.map((c) => (
          <li key={c.vendor_id} style={{ borderBottom: `1px solid ${C.border}` }}>
            <button type="button" onClick={() => onOpen(c.vendor_id)} aria-current={c.vendor_id === partnerId || undefined}
              style={{ display: "block", width: "100%", textAlign: "left", border: 0, color: C.ink, padding: "12px 14px", cursor: "pointer", background: c.vendor_id === partnerId ? "var(--bk-blue-bg)" : "transparent" }}>
              <span style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
                <strong style={{ fontSize: 14, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.name}</strong>
                {c.unread > 0
                  ? <span aria-label={`${c.unread} new`} style={{ background: "#0F3D91", color: "#fff", borderRadius: 999, minWidth: 20, textAlign: "center", padding: "2px 6px", fontSize: 12, fontWeight: 700, flexShrink: 0 }}>{c.unread}</span>
                  : c.last && <span style={{ fontSize: 12, color: C.muted, flexShrink: 0 }}>{when(c.last.created_at)}</span>}
              </span>
              <span style={{ display: "block", fontSize: 13, color: C.muted, marginTop: 3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {c.last ? `${c.last.from_partner ? "" : "You: "}${c.last.body}` : "No messages yet"}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {chat ? <Chat key={chat.vendor_id} chat={chat} onBack={() => onOpen(null)} onChanged={load} />
        : <p className="partner-chats-empty" style={{ margin: "auto", fontSize: 14, color: C.muted, padding: 20 }}>Choose a travel partner.</p>}
      <style>{`
        @media (max-width: 760px) {
          .partner-chats { grid-template-columns: minmax(0, 1fr) !important; height: max(380px, calc(100dvh - 260px)) !important }
          .partner-chats.has-chat .partner-chats-list, .partner-chats:not(.has-chat) .partner-chats-empty { display: none }
          .partner-chats-list { border-right: 0 !important }
        }
        @media (min-width: 761px) { .partner-chat-back { display: none !important } }
      `}</style>
    </div>
  );
}

function Chat({ chat, onBack, onChanged }) {
  const [messages, setMessages] = useState(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const list = useRef(null);
  const newest = messages?.at(-1)?.id;
  const url = `/vendors/${chat.vendor_id}/messages`;

  const load = useCallback(() => API.get(url)
    .then(({ data }) => { setMessages((old) => (old && old.at(-1)?.id > (data.messages.at(-1)?.id || 0) ? old : data.messages)); setError(""); })
    .catch((err) => setError(errorText(err, "Couldn't load this chat."))), [url]);
  usePolling(load);
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
    if (newest) { onChanged(); refreshMenuCounts(); } // the unread numbers are gone now
  }, [newest, onChanged]);

  const send = async (e) => {
    e?.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const { data } = await API.post(url, { body: text });
      setMessages(data.messages);
      setText("");
    } catch (err) {
      setError(errorText(err, "Couldn't send. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label={`Chat with ${chat.name}`} style={{ display: "flex", flexDirection: "column", minHeight: 0, minWidth: 0 }}>
      <header style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", borderBottom: `1px solid ${C.border}` }}>
        <button type="button" className="partner-chat-back" onClick={onBack} aria-label="All chats" style={{ ...btn(), padding: 10 }}><ArrowLeft size={16} /></button>
        <div style={{ minWidth: 0, flex: 1 }}>
          <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{chat.name}</h2>
          <p style={{ margin: "1px 0 0", fontSize: 12, color: C.muted }}>{chat.phone}{chat.is_active ? "" : " · turned off"}</p>
        </div>
        <a href={`tel:${chat.phone}`} aria-label={`Call ${chat.name}`} style={{ ...btn(), padding: 10, textDecoration: "none" }}><Phone size={15} /></a>
      </header>
      <div ref={list} role="log" aria-live="polite" tabIndex={0} aria-label="Messages" style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
        {!messages ? <p style={{ fontSize: 13, color: C.muted }}>{error ? "" : "Loading…"}</p>
          : messages.length === 0 ? <p style={{ margin: "auto", fontSize: 13, color: C.muted }}>No messages yet. Write the first one.</p>
            : messages.map((m) => (
              <div key={m.id} style={{ alignSelf: m.from_partner ? "flex-start" : "flex-end", maxWidth: "82%" }}>
                <div style={{ background: m.from_partner ? "var(--bk-soft)" : "var(--bk-blue-bg)", borderRadius: 12, padding: "9px 12px", fontSize: 14, lineHeight: 1.5, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                  {m.booking && (
                    <Link to={`/admin/bookings?q=${m.booking.booking_id.split("-")[0]}`} style={{ display: "block", fontSize: 12, fontWeight: 700, color: "var(--bk-blue)", marginBottom: 4 }}>
                      About booking #{m.booking.booking_id.split("-")[0].toUpperCase()}, {m.booking.event_title}
                    </Link>
                  )}
                  {m.body}
                </div>
                <p style={{ margin: "3px 4px 0", fontSize: 11, color: C.muted, textAlign: m.from_partner ? "left" : "right" }}>{m.from_partner ? "" : `${m.admin_name || "Team"} · `}{when(m.created_at)}</p>
              </div>
            ))}
      </div>
      {error && <p role="alert" style={{ margin: 0, padding: "8px 14px 0", fontSize: 13, color: C.red }}>{error}</p>}
      {chat.is_active ? (
        <form onSubmit={send} style={{ display: "flex", gap: 8, alignItems: "flex-end", padding: 12, borderTop: `1px solid ${C.border}` }}>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={2000} aria-label="Your message" placeholder="Write a message"
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia("(min-width: 761px)").matches) { e.preventDefault(); send(); } }}
            style={{ ...inputStyle, fontSize: 16, resize: "none", fontFamily: "inherit", lineHeight: 1.4, minWidth: 0 }} />
          <button type="submit" disabled={busy || !text.trim()} style={{ ...btn("primary"), padding: "12px 14px", opacity: busy || !text.trim() ? 0.5 : 1 }}><Send size={15} /> {busy ? "Sending…" : "Send"}</button>
        </form>
      ) : <p style={{ margin: 0, padding: 14, fontSize: 13, color: C.muted, borderTop: `1px solid ${C.border}` }}>This partner is turned off, so they can&apos;t read messages.</p>}
    </section>
  );
}

function Box({ children }) {
  return <div style={{ padding: "44px 20px", textAlign: "center", background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, color: C.muted, fontSize: 14 }}>{children}</div>;
}
