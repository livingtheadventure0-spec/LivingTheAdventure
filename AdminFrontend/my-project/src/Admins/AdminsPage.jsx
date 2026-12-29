import { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import { KeyRound, Plus, ScrollText, SlidersHorizontal, Trash2 } from "lucide-react";
import API from "../api";
import { describePermissions, useAccess } from "../access";
import { errorText } from "../components/adminUi";
import { Button, Loading, Page, Problem, Switch, Tag } from "../components/page";
import useLoad from "../hooks/useLoad";
import { AdminForm, PasswordForm, RemoveAdmin } from "./AdminDialogs";

/**
 * Admins (super admin only): add admins, choose which pages each one can use,
 * turn accounts off, set a new password, or remove them.
 * The backend enforces every rule (Backend/admin/service/access.py).
 */

const fetchAdmins = () => API.get("/admin/admins").then(({ data }) => (Array.isArray(data) ? data : []));
const nameOf = (admin) => admin.name || admin.email.split("@")[0];
const day = (value) => new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

function AdminCard({ admin, isMe, busy, onEdit, onPassword, onRemove, onToggle }) {
  return (
    <li className="rounded-2xl border border-[#E3E8F0] bg-white p-5">
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${admin.is_super_admin ? "bg-[#0F3D91] text-white" : "bg-[#EAF0FB] text-[#0F3D91]"}`}>{nameOf(admin).charAt(0).toUpperCase()}</span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h2 className="break-words font-semibold text-[#0F172A]">{nameOf(admin)}{isMe && <span className="font-normal text-[#5B6475]"> (you)</span>}</h2>
            {admin.is_super_admin && <Tag tone="blue">Super admin</Tag>}
            {!admin.is_active && <Tag tone="red">Turned off</Tag>}
          </div>
          <p className="[overflow-wrap:anywhere] text-sm text-[#5B6475]">{admin.email}{admin.created_at && ` · added ${day(admin.created_at)}`}</p>
          <p className="mt-2 text-sm leading-relaxed text-[#334155]">
            {admin.is_super_admin ? "Can use everything and manage admins. Can't be limited, turned off or removed." : `Can use: ${describePermissions(admin.permissions) || "Settings only"}`}
          </p>
        </div>
        {!admin.is_super_admin && !isMe && <Switch on={admin.is_active} disabled={busy} onClick={onToggle} aria-label={`${nameOf(admin)} can sign in`} title={admin.is_active ? "Turn off" : "Turn on"} />}
      </div>
      <div className="mt-4 flex flex-wrap gap-2 sm:pl-14">
        {!admin.is_super_admin && !isMe && (
          <>
            <Button icon={SlidersHorizontal} onClick={onEdit}>Change access</Button>
            <Button icon={KeyRound} onClick={onPassword}>Set password</Button>
          </>
        )}
        <Link to={`/admin/logs?who=${admin.admin_id}`} className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#E3E8F0] bg-white px-3.5 text-sm font-medium text-[#334155] hover:bg-[#F8FAFD]"><ScrollText size={16} aria-hidden="true" />What they did</Link>
        {!admin.is_super_admin && !isMe && <Button icon={Trash2} onClick={onRemove} aria-label={`Remove ${nameOf(admin)}`} title="Remove" />}
      </div>
    </li>
  );
}

export default function AdminsPage() {
  const { me } = useAccess();
  const { data: admins, loading, error, reload, setData } = useLoad(fetchAdmins, "Couldn't load the admins.");
  const [open, setOpen] = useState(null); // { what: "form" | "password" | "remove", admin }
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState("");
  const close = useCallback(() => setOpen(null), []);

  const done = (text) => { setOpen(null); setProblem(""); setNote(text); };
  const replace = (row) => setData((list) => list.map((a) => (a.admin_id === row.admin_id ? row : a)));

  const toggle = async (admin) => {
    setOpen(null);
    setBusy(admin.admin_id);
    setNote("");
    setProblem("");
    try {
      const { data } = await API.put(`/admin/admins/${admin.admin_id}`, { is_active: !admin.is_active });
      replace(data);
      setNote(data.is_active ? `${nameOf(data)} can sign in again.` : `${nameOf(data)} is turned off and can't sign in or do anything now.`);
    } catch (err) {
      setProblem(errorText(err, "Couldn't save. Please try again."));
    } finally {
      setBusy("");
    }
  };

  return (
    <Page narrow title="Admins" text="Who can use this admin, and which pages each person can open. Changes work right away and are saved in Logs."
      onRefresh={reload} loading={loading} actions={<Button kind="primary" icon={Plus} onClick={() => setOpen({ what: "form" })}>Add admin</Button>}>
      <Problem>{error || problem}</Problem>
      {note && <p role="status" className="mb-5 rounded-xl bg-[#E9F6EF] px-4 py-3 text-sm text-[#15803D]">{note}</p>}
      {!admins && loading && <Loading rows={3} />}
      {admins && (
        <ul className="space-y-3">
          {admins.map((admin) => (
            <AdminCard key={admin.admin_id} admin={admin} isMe={admin.admin_id === me?.admin_id} busy={busy === admin.admin_id}
              onEdit={() => setOpen({ what: "form", admin })} onPassword={() => setOpen({ what: "password", admin })}
              onRemove={() => setOpen({ what: "remove", admin })} onToggle={() => toggle(admin)} />
          ))}
        </ul>
      )}
      {admins?.length === 1 && <p className="mt-4 text-sm text-[#5B6475]">You are the only admin. Use Add admin to give someone limited access.</p>}

      {open?.what === "form" && (
        <AdminForm admin={open.admin} onClose={close} onDone={(row) => {
          if (open.admin) replace(row); else setData((list) => [...(list || []), row]);
          done(open.admin ? `Access saved for ${nameOf(row)}.` : `${nameOf(row)} is added. Share the email and first password with them privately.`);
        }} />
      )}
      {open?.what === "password" && <PasswordForm admin={open.admin} onClose={close} onDone={() => done(`New password set for ${nameOf(open.admin)}. Share it with them privately.`)} />}
      {open?.what === "remove" && (
        <RemoveAdmin admin={open.admin} onClose={close} onTurnOff={() => toggle(open.admin)} onDone={() => {
          setData((list) => list.filter((a) => a.admin_id !== open.admin.admin_id));
          done(`${nameOf(open.admin)} is removed.`);
        }} />
      )}
    </Page>
  );
}
