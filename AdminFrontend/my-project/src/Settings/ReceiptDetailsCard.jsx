import { useState } from "react";
import API from "../api";
import { errorText } from "../components/adminUi";
import { Button, Loading, Problem } from "../components/page";
import useLoad from "../hooks/useLoad";
import Card from "./Card";

/**
 * Settings → Receipt details: the business details printed on every payment
 * receipt PDF (customer Profile → Receipt, admin Bookings → Receipt).
 * Backend: Backend/receipts/api.py. For admins with the bookings area.
 */

const FIELDS = [
  { key: "business_name", label: "Business name", max: 80 },
  { key: "address", label: "Address", max: 200, wide: true },
  { key: "phone", label: "Phone", max: 30, type: "tel" },
  { key: "email", label: "Email", max: 80, type: "email" },
  { key: "gstin", label: "GSTIN (optional)", max: 15, hint: "Leave empty if you're not GST registered." },
  { key: "note", label: "Note at the bottom (optional)", max: 300, wide: true, multiline: true, hint: "For example: \"Cancellations follow our refund policy.\"" },
];
const GSTIN = /^[0-9]{2}[A-Za-z0-9]{13}$/;
const inputClass = "w-full rounded-xl border border-[#E3E8F0] bg-white px-3.5 py-2.5 text-base text-[#0F172A] outline-none focus:border-[#1E4FB4] sm:text-sm";

const fetchDetails = () => API.get("/receipts/admin/settings").then(({ data }) => data);

export default function ReceiptDetailsCard() {
  const { data, loading, error, setData } = useLoad(fetchDetails, "Couldn't load the receipt details.");
  if (!data) return loading ? <Loading rows={3} /> : <Problem>{error}</Problem>;
  return <Details saved={data} onSaved={setData} />;
}

function Details({ saved, onSaved }) {
  const [form, setForm] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const changed = FIELDS.some((f) => (form[f.key] || "") !== (saved[f.key] || ""));
  const gstBad = form.gstin && !GSTIN.test(form.gstin.trim());
  const nameEmpty = !(form.business_name || "").trim();

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setNote(null);
    try {
      const body = Object.fromEntries(FIELDS.map((f) => [f.key, (form[f.key] || "").trim()]));
      const { data } = await API.put("/receipts/admin/settings", body);
      onSaved(data);
      setForm(data);
      setNote({ ok: true, text: "Saved. New receipts use these details." });
    } catch (err) {
      setNote({ ok: false, text: errorText(err, "Couldn't save.") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Receipt details" text="Printed on every payment receipt. Customers download receipts from their Profile, and you can from a booking.">
      <form onSubmit={save} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {FIELDS.map((f) => {
          const Input = f.multiline ? "textarea" : "input";
          const bad = (f.key === "gstin" && gstBad) || (f.key === "business_name" && nameEmpty);
          return (
            <div key={f.key} className={f.wide ? "sm:col-span-2" : ""}>
              <label htmlFor={`rc-${f.key}`} className="mb-1.5 block text-sm font-medium text-[#0F172A]">{f.label}</label>
              <Input
                id={`rc-${f.key}`}
                type={f.multiline ? undefined : f.type || "text"}
                rows={f.multiline ? 2 : undefined}
                maxLength={f.max}
                value={form[f.key] || ""}
                onChange={(e) => setForm((v) => ({ ...v, [f.key]: f.key === "gstin" ? e.target.value.toUpperCase() : e.target.value }))}
                aria-invalid={bad || undefined}
                className={`${inputClass} ${bad ? "border-[#B42318]" : ""} ${f.multiline ? "resize-y" : ""}`}
              />
              {f.key === "business_name" && nameEmpty ? <p className="mt-1 text-xs text-[#B42318]">A receipt needs the business name.</p> : f.key === "gstin" && gstBad
                ? <p className="mt-1 text-xs text-[#B42318]">A GSTIN has 15 letters and numbers, like 27ABCDE1234F1Z5.</p>
                : f.hint && <p className="mt-1 text-xs text-[#5B6475]">{f.hint}</p>}
            </div>
          );
        })}
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
          <Button kind="primary" type="submit" disabled={busy || !changed || gstBad || nameEmpty}>{busy ? "Saving…" : "Save"}</Button>
          {note?.ok && !changed && <p role="status" className="text-sm font-medium text-[#15803D]">{note.text}</p>}
          {note && !note.ok && <p role="alert" className="text-sm font-medium text-[#B42318]">{note.text}</p>}
        </div>
      </form>
    </Card>
  );
}
