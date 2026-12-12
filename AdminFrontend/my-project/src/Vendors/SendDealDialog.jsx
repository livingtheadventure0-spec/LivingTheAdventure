import { useMemo, useState } from "react";
import { Check, Copy, MessageCircle } from "lucide-react";
import { Dialog, Field } from "../components/AdminDialog";
import { btn, C, inputStyle } from "../components/adminUi";
import { whatsappLink } from "../Trips/tripText";
import { EmailButton, EmailStatus } from "./EmailSend";
import { useVendorEmail } from "./useVendorEmail";
import { commissionText, dealMessage, eventOffer } from "./vendorText";

const dealOf = (client) => ({ type: client.commission_type || "percent", value: client.commission_value ?? "" });

/**
 * Tell B2B clients about an event: link, price and their own commission. WhatsApp
 * opens one chat at a time, so "Next client" moves down the list.
 */
export default function SendDealDialog({ clients, firstId, events, departures, eventId, onClose }) {
  // Events on the website only: ones that can be booked first, newest first.
  const choices = useMemo(() => events
    .filter((e) => e.published)
    .map((e) => ({ ...e, offer: eventOffer(e, departures) }))
    .sort((a, b) => Boolean(b.offer.prices) - Boolean(a.offer.prices) || b.page_id - a.page_id), [events, departures]);

  const [clientId, setClientId] = useState(firstId ?? clients[0].id);
  const [chosen, setChosen] = useState(() => (choices.find((e) => e.event_id === eventId) || choices[0])?.event_id || "");
  const [deals, setDeals] = useState({}); // changed for this message only, by client
  const [note, setNote] = useState("");
  const [edited, setEdited] = useState(null);
  const [copied, setCopied] = useState(false);
  const [opened, setOpened] = useState([]); // "client:event" already opened in WhatsApp or emailed

  const client = clients.find((c) => c.id === clientId) || clients[0];
  const event = choices.find((e) => e.event_id === chosen);
  const deal = deals[client.id] || dealOf(client);
  // Their coupon gives the saved commission, so it can't go with a different one.
  const changed = deal.type !== client.commission_type || Number(deal.value) !== client.commission_value;
  const code = client.coupon?.is_active && !changed ? client.coupon.code : "";
  const text = edited ?? (event ? dealMessage(event, event.offer, client, deal, note, code) : "");

  const mail = useVendorEmail(client, `New event: ${event?.title || ""}`, text);

  // Changing anything above writes the message again, so hand edits are dropped.
  const change = (fn) => { fn(); setEdited(null); setCopied(false); };
  const setDeal = (key, value) => change(() => setDeals((d) => ({ ...d, [client.id]: { ...deal, [key]: value } })));
  const isOpened = (c) => opened.includes(`${c.id}:${chosen}`);
  const markOpened = () => setOpened((list) => (isOpened(client) ? list : [...list, `${client.id}:${chosen}`]));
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
  const linkStyle = (kind, extra = {}) => ({ ...btn(kind), textDecoration: "none", justifyContent: "center", ...extra, ...(ready ? {} : { opacity: 0.45, pointerEvents: "none" }) });

  return (
    <Dialog title="Send event deal" onClose={onClose} wide>
      {choices.length === 0 ? (
        <p style={{ fontSize: 13, color: C.muted }}>No event is published on the website yet.</p>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 14 }}>
          <Field label="Event">
            <select value={chosen} onChange={(e) => change(() => setChosen(e.target.value))} style={inputStyle}>
              {choices.map((e) => <option key={e.event_id} value={e.event_id}>{e.title}{e.offer.prices ? "" : " (no dates to book)"}</option>)}
            </select>
          </Field>
          {event && !event.offer.prices && <p style={{ margin: 0, fontSize: 13, color: "var(--bk-amber)" }}>This event has no coming date with a price, so the message has no dates or price.</p>}

          <div className="deal-grid" style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr", gap: 12 }}>
            <Field label={clients.length > 1 ? `B2B client (${clients.filter(isOpened).length} of ${clients.length} done)` : "B2B client"}>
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
          {problem ? <p role="alert" style={{ margin: "-4px 0 0", fontSize: 13, color: C.red }}>{problem}</p>
            : changed && <p style={{ margin: "-4px 0 0", fontSize: 12, color: C.muted }}>Changed for this message only. {client.name}&apos;s saved commission stays {commissionText(client.commission_type, client.commission_value)}.{client.coupon?.is_active ? " Their coupon code is left out, because it gives the saved commission." : ""}</p>}

          <Field label="Extra note (optional)">
            <input value={note} onChange={(e) => change(() => setNote(e.target.value))} placeholder="e.g. Deal is valid till 31 December" style={inputStyle} />
          </Field>
          <Field label="Message (you can edit it)">
            <textarea value={text} onChange={(e) => { setEdited(e.target.value); setCopied(false); }} rows={13} style={{ ...inputStyle, resize: "vertical", fontFamily: "inherit", lineHeight: 1.5 }} />
          </Field>
        </div>
      )}

      <EmailStatus mail={mail} />
      <div className="bk-dialog-footer deal-footer" style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
        {clients.length > 1 && <button type="button" onClick={() => change(() => setClientId(next.id))} style={{ ...btn(), marginRight: "auto" }}>Next client</button>}
        <button type="button" onClick={copy} disabled={!ready} style={btn()}>{copied ? <><Check size={14} /> Copied</> : <><Copy size={14} /> Copy</>}</button>
        {client.email && <EmailButton mail={mail} disabled={!ready || !text.trim()} onSent={markOpened} />}
        <a href={ready ? whatsappLink(client.phone, text) : undefined} aria-disabled={!ready} onClick={markOpened} target="_blank" rel="noreferrer" style={linkStyle("primary", { background: "#17803f" })}>
          <MessageCircle size={14} /> Open in WhatsApp
        </a>
      </div>
      <style>{`
        @media (max-width: 560px) {
          .deal-grid { grid-template-columns: 1fr 1fr !important }
          .deal-grid > :first-child { grid-column: 1 / -1 }
          .deal-footer > * { margin-right: 0 !important }
          .deal-footer > a { padding: 12px !important }
          .deal-footer > a:last-child { grid-column: 1 / -1 }
        }
      `}</style>
    </Dialog>
  );
}
