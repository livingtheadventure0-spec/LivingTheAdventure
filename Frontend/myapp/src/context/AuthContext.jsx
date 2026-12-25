import { createContext, useContext, useEffect, useState } from "react";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { auth } from "../Authentication/firebase";
import { forgetPush } from "../utils/push.js";
import { forgetPartner } from "../utils/partner.js";
import FirstPhoto from "../first/FirstPhoto.jsx";

const AuthContext = createContext();

// Firebase reads the saved sign-in from the browser's storage. When the phone or computer is
// full, that can hang for ever, so the page is shown as signed out after a few seconds. If the
// answer comes later, the visitor is signed in then. Pages only for signed-in people send
// others away, so they wait longer.
const waitForSignIn = () => (/^\/(profile|partner)\b/.test(window.location.pathname) ? 15000 : 4000);

export function AuthProvider({ children }) {

    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {

        const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
            try {
                // Simple client-side session expiry.
                // Firebase keeps users logged in by default (persistent local session + token refresh).
                // We enforce a max session age so the UI requires login again after N days.
                const MAX_AGE_DAYS = Number(import.meta.env?.VITE_AUTH_MAX_AGE_DAYS ?? 7);
                const MAX_AGE_MS = Math.max(0, MAX_AGE_DAYS) * 24 * 60 * 60 * 1000;

                if (firebaseUser) {
                    const key = "auth:loginAt";
                    const now = Date.now();
                    const stored = Number(localStorage.getItem(key));

                    // First time we see a logged-in user on this device, stamp login time.
                    if (!stored || Number.isNaN(stored)) {
                        localStorage.setItem(key, String(now));
                        setUser(firebaseUser);
                        setLoading(false);
                        return;
                    }

                    // Expired -> force sign out so app asks for login again.
                    if (MAX_AGE_MS > 0 && now - stored > MAX_AGE_MS) {
                        localStorage.removeItem(key);
                        signOut(auth).finally(() => {
                            setUser(null);
                            setLoading(false);
                        });
                        return;
                    }
                } else {
                    localStorage.removeItem("auth:loginAt");
                    forgetPartner();
                }
            } catch {
                // If anything goes wrong, fall back to normal behaviour.
            }

            setUser(firebaseUser);
            setLoading(false);
        });

        const giveUp = setTimeout(() => setLoading(false), waitForSignIn());

        return () => {
            clearTimeout(giveUp);
            unsubscribe();
        };

    }, []);

    const logout = async () => {
        localStorage.removeItem("auth:loginAt");
        // Bookings saved on this device for a fast profile page (see Profile.jsx).
        Object.keys(localStorage).filter((k) => k.startsWith("lta_my_bookings_")).forEach((k) => localStorage.removeItem(k));
        forgetPartner();
        await forgetPush(user);
        await signOut(auth);
    };

    return (
        <AuthContext.Provider value={{ user, logout }}>
            {loading ? <FirstPhoto /> : children}
        </AuthContext.Provider>
    );
}

export const useAuth = () => useContext(AuthContext);