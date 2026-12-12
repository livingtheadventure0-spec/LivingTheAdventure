import { useState } from "react";
import API from "../api";
import { errorText } from "../components/adminUi";

/**
 * Sends a message to a vendor's saved email from the office mailbox, and remembers
 * what went out so the same message isn't sent twice by accident.
 */
export function useVendorEmail(vendor, subject, text) {
  const [sent, setSent] = useState([]); // "vendor|subject|message" already sent
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(null); // { key, message }
  const key = `${vendor.id}|${subject}|${text}`;

  const send = async () => {
    setBusy(true);
    setFailed(null);
    try {
      // Email shows WhatsApp's *bold* marks as plain stars, so take them out.
      await API.post(`/vendors/${vendor.id}/email`, { subject, body: text.replace(/\*([^*\n]+)\*/g, "$1") });
      setSent((list) => [...list, key]);
      return true;
    } catch (err) {
      setFailed({ key, message: errorText(err, "Please try again.") });
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { send, busy, sent: sent.includes(key), error: failed?.key === key ? failed.message : "", email: vendor.email };
}
