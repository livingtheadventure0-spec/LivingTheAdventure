import { Moon, Sun } from "lucide-react";
import { useTheme } from "../theme";

export default function ThemeToggle({ className = "" }) {
    const [theme, toggle] = useTheme();
    const dark = theme === "dark";
    return (
        <button
            type="button"
            onClick={toggle}
            aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
            title={dark ? "Light mode" : "Dark mode"}
            className={`flex h-10 w-10 items-center justify-center rounded-full bg-[#F3F6FB] text-[#334155] transition-colors hover:text-[#0F172A] ${className}`}
        >
            {dark ? <Sun size={18} /> : <Moon size={18} />}
        </button>
    );
}
