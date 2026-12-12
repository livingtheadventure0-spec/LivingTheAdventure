import { useMemo, useState } from "react";
import { Check, Copy, MessageCircle } from "lucide-react";
import API from "../api";
import { Dialog, Field } from "../components/AdminDialog";
import { btn, C, errorText, inputStyle, labelStyle } from "../components/adminUi";
import { fmtDay, whatsappLink } from "../Trips/tripText";
import { EmailButton, EmailStatus } from "./EmailSend";
import EventPicker from "./EventPicker";
import { useVendorEmail } from "./useVendorEmail";
import { dealMessage, eventOffer, suggestCode } from "./vendorText";

/**
 * Share an event with travel partners: their commission, their own coupon for this event
 * (till the event date) and the message. WhatsApp opens one chat at a time, so
 * "Next partner" moves down the list.
 */
export default function SendDealDialog({ clients, firstId, events, departures, eventId, onClose, onShared }) {
  // Events on the website only: ones that can be booked first, newest first.
  const choices = useMemo(() => events
    .filter((e) => e.published)
    .map((e) => ({ ...e, offer: eventOffer(e, departures) }))
    .sort((a, b) => Boolean(b.offer.prices) - Boolean(a.offer.prices) || b.page_id - a.page_id), [events, departures]);

  const [clientId, setClientId] = useState(firstId ?? clients[0].id);
  const [chosen, setChosen] = useState(() => choices.find((e) => e.event_id === eventId)?.event_id || "");
  const [picking, setPicking] = useState(!chosen); // the event list is open
  const [drafts, setDrafts] = useState({}); // typed but not saved, by "client:event"
  const [saved, setSaved] = useState({}); // coupons made or stopped here, by "client:event"
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(null); // { key, message }
  const [note, setNote] = useState("");
  const [edited, setEdited] = useState(null);
  const [copied, setCopied] = useState(false);
  const [opened, setOpened] = useState([]); // "client:event" already opened in WhatsApp or emailed

  const client = clients.find((c) => c.id === clientId) || clients[0];
  const event = choices.find((e) => e.event_id === chosen);
  const key = `${client.id}:${chosen}`;
  const shareOf = (id) => (`${client.id}:${id}` in saved ? saved[`${client.id}:${id}`] : client.shares.find((x) => x.event_id === id));
  const share = shareOf(chosen);
  const live = share?.status === "active";
  // The coupon as saved, or what a new one starts with: usual commission, till the last trip date.
  const start = {
    type: share?.commission_type || client.commission_type || "percent",
    value: share?.commission_value ?? client.commission_value ?? "",
    ends_on: live ? share.ends_on : event?.offer.lastDay || "",
  };
  const deal = { ...start, ...drafts[key] };
  const taken = [...clients.flatMap((c) => c.shares), ...Object.values(saved).filter(Boolean)].map((x) => x.code);
  const code = drafts[key]?.code ?? share?.code ?? (event ? suggestCode(client, event, deal.value, taken) : "");
  const changed = live && (deal.type !== share.commission_type || Number(deal.value) !== share.commission_value || deal.ends_on !== share.ends_on || code !== share.code);
  // Only a saved coupon goes in the message, never one that doesn't work yet.
  const text = edited ?? (event ? dealMessage(event, event.offer, client, deal, note, live && !changed ? share : null) : "");

  const mail = useVendorEmail(client, `New event: ${event?.title || ""}`, text);

  // Changing anything above writes the message again, so hand edits are dropped.
  const change = (fn) => { fn(); setEdited(null); setCopied(false); };
  const setDeal = (field, v) => change(() => { setFailed(null); setDrafts((d) => ({ ...d, [key]: { ...d[key], [field]: v } })); });
  const isOpened = (c) => opened.includes(`${c.id}:${chosen}`);
  const markOpened = () => setOpened((list) => (isOpened(client) ? list : [...list, key]));
  const next = clients[(clients.indexOf(client) + 1) % clients.length];

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch { /* not allowed here: the text can still be selected */ }
  };

  const value = Number(deal.value);
  const problem = !(value > 0) ? "Enter the commission per person."
    : deal.type === "percent" && value > 100 ? "A percentage can't be more than 100."
      : deal.type === "fixed" && event?.offer.prices && value >= event.offer.prices[0] ? "This commission is as much as the price. Please check it."
        : "";
  const ready = Boolean(event) && !problem;

  const run = async (call, result) => {
    setBusy(true);
    setFailed(null);
    try {
      const { data } = await call();
      change(() => {
        setSaved((all) => ({ ...all, [key]: result(data) }));
        setDrafts((d) => ({ ...d, [key]: undefined }));
      });
      onShared();
    } catch (err) {
      setFailed({ key, message: errorText(err, "Couldn't save the coupon.") });
    } finally {
      setBusy(false);
    }
  };
  const saveCoupon = () => run(() => API.put(`/vendors/${client.id}/shares`, {
    event_id: chosen, code, commission_type: deal.type, commission_value: value, ends_on: deal.ends_on,
  }), (data) => data);
  const stopCoupon = () => run(() => API.delete(`/vendors/${client.id}/shares/${share.id}`), () => (share.bookings ? { ...share, status: "paused" } : null));
  const linkStyle = (kind, extra = {}) => ({ ...btn(kind), textDecoration: "none", justifyContent: "center", ...extra, ...(ready ? {} : { opacity: 0.45, pointerEvents: "none" }) });

  return (
    <Dialog title="Send event deal" onClose={onClose} wide>
      {choices.length === 0 ? (
        <p style={{ fontSize: 13, color: C.muted }}>No event is published on the website yet.</p>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 14 }}>
          <div>
            <span style={labelStyle}>{picking ? `Choose the event to share${clients.length > 1 ? "" : ` with ${client.name}`}` : "Event"}</span>
            <EventPicker events={choices.map((e) => ({ ...e, share: shareOf(e.event_id) }))} chosen={chosen} clientName={client.name}
              open={picking} onOpen={() => setPicking(true)} onChoose={(id) => change(() => { setChosen(id); setPicking(false); })} />
          </div>
          {!picking && <>
          {event && !event.offer.prices && <p style={{ margin: 0, fontSize: 13, color: "var(--bk-amber)" }}>This event has no coming date with a price, so the message has no dates or price.</p>}

          <div className="deal-grid" style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr", gap: 12 }}>
            <Field label={clients.length > 1 ? `Travel partner (${clients.filter(isOpened).length} of ${clients.length} done)` : "Travel partner"}>
              <select value={client.id} onChange={(e) => change(() => setClientId(Number(e.target.value)))} style={inputStyle}>
                {clients.map((c) => <option key={c.id} value={c.id}>{isOpened(c) ? "✓ " : ""}{c.name}</option>)}
              </select>
            </Field>
            <Field label="Commission type">
              <select value={deal.type} onChange={(e) => setDeal("type", e.target.value)} style={inputStyle}>
                <option value="percent">%</option>
                <option value="fixed">Fixed ₹</option>
              </select>
            </Field>
            <Field label="Per person">
              <input type="number" min="0" step="any" value={deal.value} onChange={(e) => setDeal("value", e.target.value)} style={inputStyle} />
            </Field>
          </div>
          {problem && <p role="alert" style={{ margin: "-4px 0 0", fontSize: 13, color: C.red }}>{problem}</p>}

          {event && (
            <section aria-label="Coupon for this event" style={{ border: `1px solid ${C.border}`, borderRadius: 10, padding: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", alignItems: "baseline", marginBottom: 10 }}>
                <strong style={{ fontSize: 13 }}>Coupon for this event</strong>
                <span role="status" style={{ fontSize: 12, fontWeight: 700, color: live ? "var(--bk-green)" : C.muted }}>
                  {live ? `On till ${fmtDay(share.ends_on)}` : share?.status === "expired" ? `Ended on ${fmtDay(share.ends_on)}` : share ? "Stopped" : "Not made yet"}
                </span>
              </div>
              <div className="deal-coupon" style={{ display: "grid", gridTemplateColumns: "3fr 2fr", gap: 12 }}>
                <Field label={share?.bookings ? "Code (used, so it can't change)" : "Code"}>
                  <input value={code} disabled={Boolean(share?.bookings)} maxLength={30} autoCapitalize="characters" autoComplete="off" spellCheck={false}
                    onChange={(e) => setDeal("code", e.target.value.toUpperCase().replace(/\s+/g, ""))} style={{ ...inputStyle, fontWeight: 700 }} />
                </Field>
                <Field label="Works till (event date)">
                  <input type="date" value={deal.ends_on} onChange={(e) => setDeal("ends_on", e.target.value)} style={inputStyle} />
                </Field>
              </div>
              <p style={{ margin: "10px 0 0", fontSize: 12, lineHeight: 1.5, color: C.muted }}>
                Only {client.name} can use it, only on this event, for as many bookings as they want. The commission comes off when they pay, so don&apos;t pay it again later.
              </p>
              {failed?.key === key && <p role="alert" style={{ margin: "10px 0 0", fontSize: 13, color: C.red }}>{failed.message}</p>}
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginTop: 12 }}>
                {(!live || changed) && <button type="button" onClick={saveCoupon} disabled={busy || Boolean(problem) || !code || !deal.ends_on} style={btn("primary")}>{busy ? "Saving…" : live ? "Save changes" : share ? "Turn on again" : "Make coupon"}</button>}
                {live && <button type="button" onClick={stopCoupon} disabled={busy} style={{ ...btn(), color: C.red }}>Stop coupon</button>}
                {(!live || changed) && <span style={{ fontSize: 12, color: C.muted }}>{live ? "Save to put the code back in the message." : "Then the code is added to the message."}</span>}
              </div>
            </section>
          )}

          <Field label="Extra note (optional)">
            <input value={note} onChange={(e) => change(() => setNote(e.target.value))} placeholder="e.g. Deal is valid till 31 December" style={inputStyle} />
          </Field>
          <Field label="Message (you can edit it)">
            <textarea value={text} onChange={(e) => { setEdited(e.target.value); setCopied(false); }} rows={13} style={{ ...inputStyle, resize: "vertical", fontFamily: "inherit", lineHeight: 1.5 }} />
          </Field>
          </>}
        </div>
      )}

      {!picking && <>
      <EmailStatus mail={mail} />
      <div className="bk-dialog-footer deal-footer" style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
        {clients.length > 1 && <button type="button" onClick={() => change(() => setClientId(next.id))} style={{ ...btn(), marginRight: "auto" }}>Next partner</button>}
        <button type="button" onClick={copy} disabled={!ready} style={btn()}>{copied ? <><Check size={14} /> Copied</> : <><Copy size={14} /> Copy</>}</button>
        {client.email && <EmailButton mail={mail} disabled={!ready || !text.trim()} onSent={markOpened} />}
        <a href={ready ? whatsappLink(client.phone, text) : undefined} aria-disabled={!ready} onClick={markOpened} target="_blank" rel="noreferrer" style={linkStyle("primary", { background: "#17803f" })}>
          <MessageCircle size={14} /> Open in WhatsApp
        </a>
      </div>
      </>}
      <style>{`
        @media (max-width: 560px) {
          .deal-grid { grid-template-columns: 1fr 1fr !important }
          .deal-grid > :first-child { grid-column: 1 / -1 }
          .deal-coupon { grid-template-columns: 1fr !important }
          .deal-footer > * { margin-right: 0 !important }
          .deal-footer > a { padding: 12px !important }
          .deal-footer > a:last-child { grid-column: 1 / -1 }
        }
      `}</style>
    </Dialog>
  );
}
