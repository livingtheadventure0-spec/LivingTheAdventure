// Is the signed-in person a travel partner? (added by the team in admin, matched by phone number)
// The answer is kept on this device so the menu knows at once, and is asked again after 12 hours.
// It only decides which links show: the server checks the number on every dashboard request.
import { useEffect, useState } from "react";
import axios from "axios";
import { apiUrl } from "../api/config.js";

const KEY = "lta_partner";
const FRESH_MS = 12 * 60 * 60 * 1000;

function read(uid) {
    try {
        const saved = JSON.parse(localStorage.getItem(KEY) || "null");
        return saved?.uid === uid ? saved : null;
    } catch {
        return null;
    }
}

/** `name` = the partner's name, or null for customers. */
export function rememberPartner(uid, name) {
    try { localStorage.setItem(KEY, JSON.stringify({ uid, name: name || null, at: Date.now() })); } catch { /* private mode */ }
}

export const forgetPartner = () => localStorage.removeItem(KEY);

/** The travel partner's name, or null. */
export function usePartnerName(user) {
    const [asked, setAsked] = useState(null); // { uid, name }
    const uid = user?.uid;
    const saved = uid ? read(uid) : null;
    const stale = Boolean(uid) && !(saved && Date.now() - saved.at < FRESH_MS);

    useEffect(() => {
        if (!stale) return undefined;
        let active = true;
        (async () => {
            try {
                const { data } = await axios.get(apiUrl("/auth/me"), { headers: { Authorization: `Bearer ${await user.getIdToken()}` } });
                rememberPartner(uid, data?.partner_name);
                if (active) setAsked({ uid, name: data?.partner_name || null });
            } catch { /* ask again next time */ }
        })();
        return () => { active = false; };
    }, [uid, stale, user]);

    if (!uid) return null;
    return asked?.uid === uid ? asked.name : saved?.name || null;
}
