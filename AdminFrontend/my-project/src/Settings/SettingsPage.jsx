import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { jwtDecode } from "jwt-decode";
import { Check, ExternalLink, LogOut } from "lucide-react";
import API from "../api";
import { describePermissions, useAccess } from "../access";
import { errorText } from "../components/adminUi";
import { Button, Page, Problem, Tabs } from "../components/page";
import PasswordInput from "../components/PasswordInput";
import { MIN_PASSWORD, passwordOk } from "../components/passwordRules";
import { clearSession } from "../session";
import Card from "./Card";
import WhatsAppCard from "./WhatsAppCard";
import ReceiptDetailsCard from "./ReceiptDetailsCard";

/**
 * Settings: the signed-in admin's account and password, the details on receipts
 * and the WhatsApp confirmations (the last two for admins with the bookings area).
 * Address: ?tab=receipts | whatsapp.
 */

const LINKS = [
  { label: "Live website", href: "https://www.livingtheadventure.in", note: "What customers see" },
  { label: "Google Search Console", href: "https://search.google.com/search-console?resource_id=https%3A%2F%2Fwww.livingtheadventure.in%2F&authuser=livingtheadventure369%40gmail.com", note: "How the site shows on Google" },
  { label: "Razorpay dashboard", href: "https://dashboard.razorpay.com", note: "Payments and refunds" },
];

const TABS = [{ id: "", label: "My account" }, { id: "receipts", label: "Receipt details" }, { id: "whatsapp", label: "WhatsApp confirmations" }];

const day = (value) => (value ? new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }) : "");

function signedInUntil() {
  try {
    const { exp } = jwtDecode(localStorage.getItem("admin_token"));
    return exp ? new Date(exp * 1000).toLocaleString("en-IN", { day: "numeric", month: "long", hour: "numeric", minute: "2-digit" }) : "";
  } catch {
    return "";
  }
}

function logOut() {
  clearSession();
  sessionStorage.clear();
  window.location.replace("/");
}

function Account({ me }) {
  const [until] = useState(signedInUntil);
  const role = me?.is_super_admin ? "Super admin, can use everything" : "Admin";
  const rows = [
    ["Email", me?.email || localStorage.getItem("admin_email")],
    ["Role", me && role],
    ["You can use", me && !me.is_super_admin && (describePermissions(me.permissions || []) || "Settings only")],
    ["To change this, ask", me && !me.is_super_admin && me.super_admin_email],
    ["Admin since", day(me?.created_at)],
    ["Signed in until", until],
  ].filter(([, value]) => value);
  return (
    <Card title="Your account" action={<Button icon={LogOut} onClick={logOut}>Log out</Button>}>
      <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[10rem_1fr]">
        {rows.map(([label, value]) => (
          <div key={label} className="sm:contents"><dt className="text-[#5B6475]">{label}</dt><dd className="break-words font-medium text-[#0F172A]">{value}</dd></div>
        ))}
      </dl>
    </Card>
  );
}

function ChangePassword() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const rules = [
    [`At least ${MIN_PASSWORD} characters`, next.length >= MIN_PASSWORD],
    ["No space at the start or end", next.length > 0 && next.trim() === next],
    ["Different from the current one", next.length > 0 && next !== current],
    ["Both new passwords match", next.length > 0 && next === again],
  ];
  const ready = current && passwordOk(next) && rules.every(([, ok]) => ok);

  const submit = async (e) => {
    e.preventDefault();
    if (!ready || saving) return;
    setSaving(true);
    setError("");
    setDone(false);
    try {
      await API.post("/admin/change-password", { current_password: current, new_password: next });
      setCurrent("");
      setNext("");
      setAgain("");
      setDone(true);
    } catch (err) {
      setError(errorText(err, "Couldn't change the password. Please try again."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card title="Change password">
      <form onSubmit={submit} className="space-y-4">
        <Problem>{error}</Problem>
        <div className="sm:max-w-[calc(50%-0.5rem)]"><PasswordInput id="current-password" label="Current password" value={current} onChange={setCurrent} autoComplete="current-password" /></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <PasswordInput id="new-password" label="New password" value={next} onChange={setNext} hint="" />
          <PasswordInput id="confirm-password" label="Type the new password again" value={again} onChange={setAgain} hint="" />
        </div>
        <ul className="grid gap-1.5 text-xs sm:grid-cols-2">
          {rules.map(([text, ok]) => (
            <li key={text} className={`flex items-center gap-2 ${ok ? "text-[#15803D]" : "text-[#5B6475]"}`}>
              <span className={`flex h-4 w-4 items-center justify-center rounded-full ${ok ? "bg-[#E9F6EF]" : "bg-[#EEF2F6]"}`}>{ok && <Check size={11} strokeWidth={3} aria-hidden="true" />}</span>{text}
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center gap-3">
          <Button kind="primary" type="submit" disabled={!ready || saving}>{saving ? "Changing…" : "Change password"}</Button>
          {done && <p role="status" className="text-sm font-medium text-[#15803D]">Password changed. Use the new one next time you sign in.</p>}
        </div>
      </form>
    </Card>
  );
}

export default function SettingsPage() {
  const { me, can } = useAccess();
  const [address, setAddress] = useSearchParams();
  const team = can("bookings");
  const asked = address.get("tab") || "";
  const tab = team && TABS.some((t) => t.id === asked) ? asked : "";

  return (
    <Page narrow title="Settings" text={team ? "Your account, and what goes on receipts and WhatsApp confirmations." : "Your account and password."}>
      {team && <Tabs items={TABS} value={tab} onChange={(id) => setAddress(id ? { tab: id } : {}, { replace: true })} className="mb-5" />}
      {tab === "receipts" && <ReceiptDetailsCard />}
      {tab === "whatsapp" && <WhatsAppCard />}
      {!tab && (
        <div className="space-y-4">
          <Account me={me} />
          <ChangePassword />
          <Card title="Other places you manage the business">
            <ul className="grid gap-3 sm:grid-cols-3">
              {LINKS.map((link) => (
                <li key={link.href}>
                  <a href={link.href} target="_blank" rel="noreferrer" className="flex h-full flex-col rounded-xl border border-[#E3E8F0] p-4 hover:bg-[#F8FAFD]">
                    <span className="flex items-center gap-1.5 text-sm font-medium text-[#0F172A]">{link.label}<ExternalLink size={13} aria-hidden="true" className="text-[#5B6475]" /></span>
                    <span className="mt-1 text-xs text-[#5B6475]">{link.note}</span>
                  </a>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}
    </Page>
  );
}
