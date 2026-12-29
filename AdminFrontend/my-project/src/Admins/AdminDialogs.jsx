import { useState } from "react";
import API from "../api";
import { Dialog } from "../components/AdminDialog";
import { Button, Problem } from "../components/page";
import PasswordInput from "../components/PasswordInput";
import { passwordOk } from "../components/passwordRules";
import { btn, errorText } from "../components/adminUi";
import AreaPicker from "./AreaPicker";

const INPUT = "h-11 w-full rounded-xl border border-[#E3E8F0] bg-white px-3.5 text-base text-[#0F172A] outline-none placeholder:text-[#5B6475] focus:border-[#1E4FB4] sm:text-sm";

/** Sends, shows what went wrong, and calls onDone(answer) when it worked. */
function useSend(onDone, problem) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const send = async (request) => {
    setBusy(true);
    setError("");
    try {
      const { data } = await request();
      onDone(data);
    } catch (err) {
      setError(errorText(err, problem));
      setBusy(false);
    }
  };
  return { busy, error, send };
}

function Footer({ onClose, children }) {
  return <div className="bk-dialog-footer flex justify-end gap-2.5"><Button onClick={onClose}>Cancel</Button>{children}</div>;
}

/** Add an admin, or change the name and access of one. */
export function AdminForm({ admin, onClose, onDone }) {
  const [name, setName] = useState(admin?.name || "");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [areas, setAreas] = useState(admin?.permissions || []);
  const { busy, error, send } = useSend(onDone, "Couldn't save. Please try again.");
  const ready = admin ? true : /^\S+@\S+\.\S+$/.test(email.trim()) && passwordOk(password) && areas.length > 0;

  const submit = (e) => {
    e.preventDefault();
    if (!ready || busy) return;
    send(() => admin
      ? API.put(`/admin/admins/${admin.admin_id}`, { name, permissions: areas })
      : API.post("/admin/admins", { email: email.trim(), name, password, permissions: areas }));
  };

  return (
    <Dialog wide title={admin ? `Access for ${admin.name || admin.email}` : "Add an admin"} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Problem>{error}</Problem>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="admin-name" className="mb-1.5 block text-sm font-medium text-[#0F172A]">Name</label>
            <input id="admin-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" className={INPUT} />
          </div>
          {!admin && (
            <div>
              <label htmlFor="admin-email" className="mb-1.5 block text-sm font-medium text-[#0F172A]">Email, used to sign in</label>
              <input id="admin-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" autoComplete="off" className={INPUT} />
            </div>
          )}
        </div>
        {!admin && <PasswordInput id="admin-password" label="First password" value={password} onChange={setPassword} hint="At least 8 characters. Share it privately. They can change it in Settings." />}
        <div>
          <p className="text-sm font-medium text-[#0F172A]">What can they use?</p>
          <p className="mb-2.5 mt-0.5 text-xs text-[#5B6475]">Pick a usual job, or tick areas and pages. Everyone can open Settings. Only you can manage admins.</p>
          <AreaPicker value={areas} onChange={setAreas} />
          {admin && !areas.length && <p className="mt-2 text-sm text-[#B45309]">Nothing is ticked, so they can only open Settings.</p>}
        </div>
        <Footer onClose={onClose}><Button kind="primary" type="submit" disabled={!ready || busy}>{busy ? "Saving…" : admin ? "Save access" : "Add admin"}</Button></Footer>
      </form>
    </Dialog>
  );
}

export function PasswordForm({ admin, onClose, onDone }) {
  const [password, setPassword] = useState("");
  const { busy, error, send } = useSend(onDone, "Couldn't set the password.");
  const submit = (e) => {
    e.preventDefault();
    if (passwordOk(password) && !busy) send(() => API.post(`/admin/admins/${admin.admin_id}/set-password`, { new_password: password }));
  };
  return (
    <Dialog title={`New password for ${admin.name || admin.email}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Problem>{error}</Problem>
        <PasswordInput id="set-password" label="New password" value={password} onChange={setPassword} />
        <p className="text-sm text-[#5B6475]">The old password stops working. Share the new one with them privately.</p>
        <Footer onClose={onClose}><Button kind="primary" type="submit" disabled={busy || !passwordOk(password)}>{busy ? "Saving…" : "Set password"}</Button></Footer>
      </form>
    </Dialog>
  );
}

export function RemoveAdmin({ admin, onClose, onDone, onTurnOff }) {
  const { busy, error, send } = useSend(onDone, "Couldn't remove this admin.");
  return (
    <Dialog title={`Remove ${admin.name || admin.email}?`} onClose={onClose}>
      <Problem>{error}</Problem>
      <p className="mb-4 text-sm leading-relaxed text-[#334155]">
        {admin.email} can't sign in again, and this can't be undone. What they did stays in Logs, but without their name.
        {admin.is_active && " To stop them for now and keep their name, turn the account off instead."}
      </p>
      <Footer onClose={onClose}>
        {admin.is_active && <Button onClick={onTurnOff} disabled={busy}>Turn off instead</Button>}
        <button type="button" disabled={busy} onClick={() => send(() => API.delete(`/admin/admins/${admin.admin_id}`))} style={btn("dangerSolid")}>{busy ? "Removing…" : "Remove"}</button>
      </Footer>
    </Dialog>
  );
}
