import { useEffect, useState } from "react";

/** Light / dark theme for the admin, remembered on this device. */
const KEY = "admin_theme";

export function currentTheme() {
    return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

export function applyTheme(theme) {
    document.documentElement.classList.toggle("dark", theme === "dark");
    try { localStorage.setItem(KEY, theme); } catch { /* private mode */ }
    window.dispatchEvent(new Event("admin-theme"));
}

export function useTheme() {
    const [theme, setTheme] = useState(currentTheme);
    useEffect(() => {
        const sync = () => setTheme(currentTheme());
        window.addEventListener("admin-theme", sync);
        return () => window.removeEventListener("admin-theme", sync);
    }, []);
    return [theme, () => applyTheme(theme === "dark" ? "light" : "dark")];
}
