import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { MIN_PASSWORD } from "./passwordRules";

const INPUT = "h-11 w-full rounded-xl border border-[#E3E8F0] bg-white pl-3.5 pr-11 text-base text-[#0F172A] outline-none focus:border-[#1E4FB4] sm:text-sm";

/** A password box with a button to show what was typed. */
export default function PasswordInput({ id, label, value, onChange, autoComplete = "new-password", hint = autoComplete === "new-password" && `At least ${MIN_PASSWORD} characters, no space at the start or end.` }) {
  const [show, setShow] = useState(false);
  const Icon = show ? EyeOff : Eye;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-[#0F172A]">{label}</label>
      <div className="relative">
        <input id={id} type={show ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} className={INPUT} />
        <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? "Hide password" : "Show password"} className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-[#5B6475] hover:text-[#0F172A]"><Icon size={17} aria-hidden="true" /></button>
      </div>
      {hint && <p className="mt-1.5 text-xs text-[#5B6475]">{hint}</p>}
    </div>
  );
}
