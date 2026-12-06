// Signing out clears this device's admin data, except what "Remember me" keeps.
export const REMEMBER_KEY = "admin_remember_email";

export function clearSession() {
    let remembered = null;
    try { remembered = localStorage.getItem(REMEMBER_KEY); } catch { /* private mode */ }
    localStorage.clear();
    if (remembered) localStorage.setItem(REMEMBER_KEY, remembered);
}
