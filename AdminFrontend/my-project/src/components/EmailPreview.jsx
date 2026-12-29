import API from "../api";
import { useCallback } from "react";
import useLoad from "../hooks/useLoad";
import { Dialog } from "./AdminDialog";
import { Problem } from "./page";

/** Pop-up with an email exactly as customers get it. `url` answers { subject, to_name, html }. */
export default function EmailPreview({ url, title, onClose }) {
  const { data: mail, error } = useLoad(useCallback(() => API.get(url).then(({ data }) => data), [url]), "Couldn't load the email.");
  return (
    <Dialog title={title} onClose={onClose} wide>
      <Problem>{error}</Problem>
      {!mail && !error && <p className="text-sm text-[#5B6475]">Loading…</p>}
      {mail && (
        <>
          <p className="mb-3 text-sm text-[#5B6475]">Subject: <strong className="font-semibold text-[#0F172A]">{mail.subject}</strong> · Example for {mail.to_name}</p>
          <iframe title="Email preview" srcDoc={mail.html} sandbox="" className="h-[60vh] w-full rounded-xl border border-[#E3E8F0]" style={{ background: "#f4f4f5" }} />
        </>
      )}
    </Dialog>
  );
}
