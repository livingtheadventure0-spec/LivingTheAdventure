import { useEffect, useState } from "react";
import { FileText, Save } from "lucide-react";
import API from "../api";
import { errorText } from "../components/adminUi";

/**
 * Settings → Receipt details: the business details printed on every payment
 * receipt PDF (customer Profile → Receipt, admin Bookings → Receipt).
 * Backend: Backend/receipts/api.py. Hidden for admins without the bookings area.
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

export default function ReceiptDetailsCard() {
  const [saved, setSaved] = useState(null);
  const [form, setForm] = useState(null);
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);

  useEffect(() => {
    let cancelled = false;
    API.get("/receipts/admin/settings")
      .then(({ data }) => { if (!cancelled && data?.business_name !== undefined) { setSaved(data); setForm(data); } })
      .catch(() => { if (!cancelled) setHidden(true); });
    return () => { cancelled = true; };
  }, []);

  if (hidden || !form) return null;
  const changed = FIELDS.some((f) => (form[f.key] || "") !== (saved[f.key] || ""));
  const gstBad = form.gstin && !GSTIN.test(form.gstin.trim());
  const nameEmpty = !form.business_name.trim();

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setNote(null);
    try {
      const body = Object.fromEntries(FIELDS.map((f) => [f.key, (form[f.key] || "").trim()]));
      const { data } = await API.put("/receipts/admin/settings", body);
      setSaved(data);
      setForm(data);
      setNote({ ok: true, text: "Saved. New receipts use these details." });
    } catch (err) {
      setNote({ ok: false, text: errorText(err, "Couldn't save.") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-3xl border border-[#E3E8F0] bg-white p-6 shadow-sm md:p-7" aria-labelledby="receipt-title">
      <div className="mb-5 flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EAF0FB] text-[#0F3D91]">
          <FileText size={19} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 id="receipt-title" className="text-lg font-serif text-[#0F172A]">Receipt details</h2>
          <p className="mt-0.5 text-sm text-[#5B6475]">
            Printed on payment receipts. Customers download them from their Profile; you can from Bookings → Receipt.
          </p>
        </div>
      </div>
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
              {f.key === "gstin" && gstBad
                ? <p className="mt-1 text-xs text-[#B42318]">A GSTIN has 15 letters and numbers, like 27ABCDE1234F1Z5.</p>
                : f.hint && <p className="mt-1 text-xs text-[#5B6475]">{f.hint}</p>}
            </div>
          );
        })}
        <div className="flex flex-col-reverse items-stretch gap-3 sm:col-span-2 sm:flex-row sm:items-center sm:justify-end">
          {note && <p role="status" className={`text-sm font-medium ${note.ok ? "text-[#15803D]" : "text-[#B42318]"}`}>{note.text}</p>}
          <button type="submit" disabled={busy || !changed || gstBad || nameEmpty}
            className="flex items-center justify-center gap-2 rounded-xl bg-[#0F3D91] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
            <Save size={15} /> {busy ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
    </section>
  );
}
