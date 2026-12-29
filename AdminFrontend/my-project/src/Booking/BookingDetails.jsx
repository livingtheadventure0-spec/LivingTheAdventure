import { Mail, MessageCircle, Phone } from "lucide-react";
import { Link } from "react-router-dom";
import { Dialog } from "../components/AdminDialog";
import { whatsappLink } from "../components/contact";
import { Button, Tag } from "../components/page";
import { rupees } from "../Dashboard/numbers";
import { BookingActionBar } from "./BookingActions";
import { momentText, statusOf, tripDateText } from "./bookingFilters";

/** Everything about one booking, in a pop-up (opened from the list, the bell and the search). */

export function StatusTags({ booking: b }) {
  const status = statusOf(b);
  return (
    <span className="flex flex-wrap gap-1.5">
      <Tag tone={status.tone}>{status.label}</Tag>
      {b.attended === false && <Tag tone="red">Didn't come</Tag>}
      {b.attended === true && <Tag tone="green">Came</Tag>}
      {b.source === "OFFLINE" && <Tag>{METHODS[b.payment_method] || "Added by the team"}</Tag>}
    </span>
  );
}

const METHODS = { CASH: "Cash", UPI: "UPI", BANK_TRANSFER: "Bank transfer", OTHER: "Paid another way", ONLINE: "Online" };
const people = (n) => `${n} ${n === 1 ? "person" : "people"}`;
const time = (value) => new Date(value).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

// Lines of a small two-column table; empty ones are left out.
function Lines({ title, rows }) {
  return (
    <section className="min-w-0 rounded-2xl border border-[#E3E8F0] p-4">
      <h3 className="mb-2 text-sm font-semibold text-[#0F172A]">{title}</h3>
      <dl className="space-y-2 text-sm">
        {rows.filter(Boolean).map(([label, value, className = "text-[#0F172A]"]) => (
          <div key={label} className="flex justify-between gap-4">
            <dt className="shrink-0 text-[#5B6475]">{label}</dt>
            <dd className={`min-w-0 break-words text-right ${className}`}>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export default function BookingDetails({ booking: b, loading, onClose, onChanged }) {
  return (
    <Dialog title="Booking" onClose={onClose} wide>
      {!b
        ? <p className="py-6 text-sm text-[#5B6475]">{loading ? "Loading the booking…" : "This booking couldn't be found. It may have been removed."}</p>
        : <Content b={b} onChanged={onChanged} />}
    </Dialog>
  );
}

function Content({ b, onChanged }) {
  const first = (b.user_name || "").split(" ")[0];
  const pickup = [b.pickup_point, b.pickup_city].filter(Boolean).join(", ");
  const discount = Number(b.discount_amount) || 0, coupon = Number(b.coupon_discount) || 0;
  const cancelled = String(b.booking_status).toUpperCase() === "CANCELLED";
  const ids = [["Booking", b.booking_id], ["Customer", b.user_id], ["Trip date", b.schedule_id], ["Razorpay order", b.razorpay_order_id], ["Razorpay payment", b.razorpay_payment_id], ["Razorpay refund", b.refund_id]];
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <Link to={`/admin/users/${b.user_id}`} className="min-w-0 break-words text-xl font-semibold text-[#1E4FB4] hover:underline">{b.user_name || "Name not given"}</Link>
          <StatusTags booking={b} />
        </div>
        <p className="break-words text-sm text-[#5B6475]">{[b.user_phone, b.user_email].filter(Boolean).join(" · ") || "No phone or email"}</p>
        {b.traveller_name && <p className="text-sm text-[#0F172A]">Booked for {b.traveller_name}, {b.traveller_phone}</p>}
        <div className="flex flex-wrap gap-2 pt-1">
          {b.user_phone && <Button icon={Phone} href={`tel:${b.user_phone}`}>Call</Button>}
          {b.user_phone && <Button kind="whatsapp" icon={MessageCircle} href={whatsappLink(b.user_phone, `Hi${first ? ` ${first}` : ""}, this is Living The Adventure about your booking for ${(b.event_title || "your trip").trim()}.`)} target="_blank" rel="noreferrer">WhatsApp</Button>}
          {b.user_email && <Button icon={Mail} href={`mailto:${b.user_email}`}>Email</Button>}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Lines title="Trip" rows={[
          ["Trip", b.event_internal_id ? <Link to={`/admin/events/${b.event_id}`} className="text-[#1E4FB4] hover:underline">{b.event_title}</Link> : b.event_title],
          ["Date", tripDateText(b)],
          ["Going", people(b.number_of_people)],
          pickup && ["Pickup", pickup],
          b.pickup_datetime && ["Pickup time", time(b.pickup_datetime)],
          ["Booked", momentText(b.created_at)],
        ]} />
        <Lines title="Money" rows={[
          [`${rupees(b.price_per_person)} × ${b.number_of_people}`, rupees(b.subtotal)],
          discount > 0 && [b.discount_label || "Discount", `− ${rupees(discount)}`, "text-[#15803D]"],
          coupon > 0 && [`Coupon ${b.coupon_code || ""}`, `− ${rupees(coupon)}`, "text-[#15803D]"],
          ["Total", rupees(b.final_amount), "font-semibold text-[#0F172A]"],
          b.paid_at && ["Paid", `${rupees(b.amount_paid)}, ${b.payment_method ? (METHODS[b.payment_method] || b.payment_method).toLowerCase() : "online"}`],
          b.paid_at && ["Paid on", momentText(b.paid_at)],
          Number(b.balance_due) > 0 && ["Still to pay", `${rupees(b.balance_due)}${b.balance_due_by ? ` by ${tripDateText({ event_start_datetime: b.balance_due_by })}` : ""}`, `font-semibold ${b.balance_overdue ? "text-[#B42318]" : "text-[#B45309]"}`],
          Number(b.refunded_amount) > 0 && ["Refunded", `${rupees(b.refunded_amount)}${b.refunded_at ? `, ${momentText(b.refunded_at)}` : ""}`],
        ]} />
      </div>

      {cancelled && b.cancelled_at && <p className="rounded-xl bg-[#FDECEA] px-4 py-3 text-sm text-[#B42318]">Cancelled {momentText(b.cancelled_at)}{b.cancelled_by ? ` by ${b.cancelled_by}` : ""}{b.cancel_reason ? `: ${b.cancel_reason}` : ""}</p>}
      {b.admin_note && <p className="rounded-xl bg-[#F8FAFD] px-4 py-3 text-sm text-[#334155]">Note: {b.admin_note}</p>}

      <BookingActionBar booking={b} onChanged={onChanged} />

      <details className="text-sm">
        <summary className="cursor-pointer py-1 text-[#5B6475] hover:text-[#0F172A]">ID numbers (for Razorpay or support)</summary>
        <dl className="mt-2 space-y-1.5">
          {ids.filter(([, id]) => id).map(([label, id]) => <div key={label} className="flex flex-wrap gap-x-3"><dt className="w-32 text-[#5B6475]">{label}</dt><dd className="min-w-0 break-all font-mono text-xs leading-5 text-[#0F172A]">{id}</dd></div>)}
        </dl>
      </details>
    </div>
  );
}
