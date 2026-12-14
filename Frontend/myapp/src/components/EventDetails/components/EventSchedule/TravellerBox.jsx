import React from "react";

const fieldClass = (bad) => `mt-2 w-full rounded-lg border bg-black px-4 py-3 text-base text-white outline-none transition-colors placeholder:text-gray-600 focus:border-white/50 sm:text-sm ${bad ? "border-red-500/60" : "border-white/15"}`;

// Travel partners book for someone else: the main person who is really going.
// `error`: "name" or "phone" when that field has to be filled in first.
function TravellerBox({ value, onChange, error }) {
    const set = (key) => (e) => onChange({ ...value, [key]: e.target.value });
    return (
        <fieldset className="min-w-0">
            <legend className="text-sm font-medium text-white">Who is travelling?</legend>
            <p className="mt-1 text-xs leading-relaxed text-gray-400">One main person for this booking. We look for this name at the pickup.</p>
            <label className="mt-3 flex min-h-11 w-fit cursor-pointer items-center gap-3 text-sm text-gray-200">
                <input type="checkbox" checked={value.self} onChange={(e) => onChange({ ...value, self: e.target.checked })} className="h-5 w-5 accent-white" />
                I&apos;m travelling myself
            </label>
            {!value.self && (
                <div className="mt-2 grid gap-4 sm:grid-cols-2">
                    <label className="block text-xs text-gray-300">Name
                        <input id="traveller-name" value={value.name} onChange={set("name")} maxLength={120} autoComplete="off" aria-invalid={error === "name"} className={fieldClass(error === "name")} />
                    </label>
                    <label className="block text-xs text-gray-300">Mobile number
                        <input id="traveller-phone" type="tel" inputMode="tel" value={value.phone} onChange={set("phone")} maxLength={20} autoComplete="off" placeholder="10-digit number" aria-invalid={error === "phone"} className={fieldClass(error === "phone")} />
                    </label>
                    {error && <p role="alert" className="text-xs text-red-400 sm:col-span-2">{error === "name" ? "Enter the name of the person travelling." : "Enter their 10-digit mobile number."}</p>}
                </div>
            )}
        </fieldset>
    );
}

export default TravellerBox;
