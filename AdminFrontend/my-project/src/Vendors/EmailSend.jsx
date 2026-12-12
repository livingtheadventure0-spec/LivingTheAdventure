import { Check, Mail } from "lucide-react";
import { btn, C } from "../components/adminUi";

/** Send button for `mail` from useVendorEmail. */
export function EmailButton({ mail, disabled, onSent }) {
  const click = async () => { if (await mail.send()) onSent?.(); };
  return (
    <button type="button" onClick={click} disabled={disabled || mail.busy || mail.sent} style={{ ...btn(), justifyContent: "center" }}>
      {mail.sent ? <><Check size={14} /> Email sent</> : <><Mail size={14} /> {mail.busy ? "Sending…" : "Send email"}</>}
    </button>
  );
}

/** The result in words, above the buttons. */
export function EmailStatus({ mail }) {
  if (!mail.email || !(mail.busy || mail.sent || mail.error)) return null;
  const color = mail.sent ? "var(--bk-green)" : mail.error ? C.red : C.muted;
  const background = mail.sent ? "var(--bk-green-bg)" : mail.error ? C.redBg : "var(--bk-soft)";
  return (
    <p role={mail.error ? "alert" : "status"} style={{ margin: "14px 0 0", padding: "10px 12px", borderRadius: 10, fontSize: 13, lineHeight: 1.5, overflowWrap: "anywhere", color, background }}>
      {mail.sent ? <><strong>Email sent</strong> to {mail.email}. A copy is in Mailbox, under Sent.</>
        : mail.error ? <><strong>Email not sent.</strong> {mail.error}</>
          : <>Sending to {mail.email}…</>}
    </p>
  );
}
