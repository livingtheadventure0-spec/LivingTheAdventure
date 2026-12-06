import { useState } from "react";
import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import API from "../api";
import { firstAllowedPath, loadMe } from "../access";
import BrandLogo from "../components/BrandLogo";
import { REMEMBER_KEY } from "../session";

function rememberedEmail() {
    try {
        return localStorage.getItem(REMEMBER_KEY) || "";
    } catch {
        return "";
    }
}

const EASE = [0.16, 1, 0.3, 1];

const fieldVariants = {
    hidden: { opacity: 0, y: 14 },
    visible: (i) => ({
        opacity: 1,
        y: 0,
        transition: {
            duration: 0.6,
            ease: EASE,
            delay: 0.15 + i * 0.08,
        },
    }),
};

function EyeIcon({ open }) {
    return open ? (
        <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            aria-hidden="true"
        >
            <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7Z" />
            <circle cx="12" cy="12" r="3" />
        </svg>
    ) : (
        <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            aria-hidden="true"
        >
            <path d="M3 3l18 18" />
            <path d="M10.6 5.2A11 11 0 0 1 12 5c7 0 11 7 11 7a13.5 13.5 0 0 1-3.4 4M6.6 6.6C3.4 8.6 1 12 1 12s4 7 11 7a10.4 10.4 0 0 0 4.4-.9" />
            <path d="M9.5 9.5a3 3 0 0 0 4.2 4.2" />
        </svg>
    );
}

export default function Login() {
    const [email, setEmail] = useState(rememberedEmail);
    const [password, setPassword] = useState("");
    // "Remember me": keep the email here and stay signed in for 30 days.
    const [remember, setRemember] = useState(() => Boolean(rememberedEmail()));
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    const handleLogin = async (event) => {
        event.preventDefault();
        setError("");
        setLoading(true);

        try {
            const res = await API.post("/admin/login", { email, password, remember });

            localStorage.setItem("admin_token", res.data.access_token);
            localStorage.setItem("admin_email", email);
            if (remember) localStorage.setItem(REMEMBER_KEY, email.trim());
            else localStorage.removeItem(REMEMBER_KEY);

            let landing = "/admin/home";
            try {
                landing = firstAllowedPath(await loadMe(true));
            } catch {
                // keep the default page; it will show "No access" if needed
            }
            window.location.replace(landing);
        } catch (err) {
            const status = err.response?.status;
            const detail = err.response?.data?.message || err.response?.data?.detail;
            if (!err.response || status >= 500) {
                setError("Can't reach the server right now. Your password wasn't checked. Please try again in a minute.");
            } else if (status === 422) {
                setError("Please enter a valid email address.");
            } else {
                setError(typeof detail === "string" ? detail : "Invalid email or password.");
            }
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="relative flex min-h-screen bg-[#F3F6FB]">
            {/* Left — login form */}
            <div className="flex w-full items-center justify-center px-6 pb-10 pt-24 sm:px-8 sm:pt-28 lg:w-1/2 lg:py-12">
                <div className="w-full max-w-md">
                    {/* Website wordmark + Admin tag */}
                    <motion.div
                        initial={{ opacity: 0, y: 14 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.6, ease: EASE }}
                        className="mb-10"
                    >
                        <Link to="/" aria-label="Living The Adventure admin" className="inline-flex">
                            <BrandLogo size="lg" />
                        </Link>
                    </motion.div>

                    {/* Login heading */}
                    <motion.div
                        initial={{ opacity: 0, y: 14 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{
                            duration: 0.6,
                            ease: EASE,
                            delay: 0.08,
                        }}
                        className="mb-9"
                    >
                        <p className="mb-3 text-[10px] font-semibold uppercase tracking-[0.24em] text-[#1E4FB4]">
                            Administration
                        </p>
                        <h1 className="mb-2 font-serif text-3xl tracking-tight text-[#0F172A]">
                            Basecamp Access
                        </h1>
                        <p className="max-w-sm text-[15px] leading-6 text-[#5B6475]">
                            Sign in to manage bookings, content, and expeditions.
                        </p>
                    </motion.div>

                    {/* Error message */}
                    {error && (
                        <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: "auto" }}
                            transition={{ duration: 0.35, ease: EASE }}
                            className="mb-6 border-l-2 border-[#C2362F] bg-[#C2362F]/[0.06] py-3 pl-4"
                            role="alert"
                            aria-live="polite"
                        >
                            <p className="text-sm text-[#C2362F]">{error}</p>
                        </motion.div>
                    )}

                    {/* Login form */}
                    <form onSubmit={handleLogin} className="space-y-7">
                        <motion.div
                            custom={0}
                            variants={fieldVariants}
                            initial="hidden"
                            animate="visible"
                        >
                            <label
                                htmlFor="email"
                                className="mb-2 block text-xs font-medium uppercase tracking-wide text-[#5B6475]"
                            >
                                Email
                            </label>
                            <input
                                id="email"
                                name="email"
                                type="email"
                                placeholder="your.email@example.com"
                                autoComplete="username"
                                className="w-full rounded-2xl border border-[#E3E8F0] bg-white px-4 py-3.5 text-[#0F172A] shadow-sm outline-none transition-colors placeholder:text-[#5B6475]/50 focus:border-[#1E4FB4] focus:ring-4 focus:ring-[#1E4FB4]/10"
                                value={email}
                                onChange={(event) => setEmail(event.target.value)}
                                required
                            />
                        </motion.div>

                        <motion.div
                            custom={1}
                            variants={fieldVariants}
                            initial="hidden"
                            animate="visible"
                        >
                            <label
                                htmlFor="password"
                                className="mb-2 block text-xs font-medium uppercase tracking-wide text-[#5B6475]"
                            >
                                Password
                            </label>
                            <div className="relative">
                                <input
                                    id="password"
                                    name="password"
                                    type={showPassword ? "text" : "password"}
                                    placeholder="Enter your password"
                                    autoComplete="current-password"
                                    className="w-full rounded-2xl border border-[#E3E8F0] bg-white px-4 py-3.5 pr-12 text-[#0F172A] shadow-sm outline-none transition-colors placeholder:text-[#5B6475]/50 focus:border-[#1E4FB4] focus:ring-4 focus:ring-[#1E4FB4]/10"
                                    value={password}
                                    onChange={(event) =>
                                        setPassword(event.target.value)
                                    }
                                    required
                                />
                                <button
                                    type="button"
                                    onClick={() =>
                                        setShowPassword((previous) => !previous)
                                    }
                                    className="absolute right-4 top-1/2 -translate-y-1/2 text-[#5B6475] transition-colors hover:text-[#0F172A]"
                                    aria-label={
                                        showPassword
                                            ? "Hide password"
                                            : "Show password"
                                    }
                                >
                                    <EyeIcon open={showPassword} />
                                </button>
                            </div>
                            <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                                <label htmlFor="remember" className="flex cursor-pointer select-none items-center gap-2.5 py-1 text-sm text-[#0F172A]">
                                    <input
                                        id="remember"
                                        name="remember"
                                        type="checkbox"
                                        checked={remember}
                                        onChange={(event) => setRemember(event.target.checked)}
                                        aria-describedby="remember-help"
                                        className="h-[18px] w-[18px] cursor-pointer rounded border-[#C9D2E0] accent-[#0F3D91]"
                                    />
                                    Remember me
                                </label>
                                <Link to="/forgot-password" className="text-sm font-medium text-[#1E4FB4] hover:underline">
                                    Forgot password or email?
                                </Link>
                            </div>
                            <p id="remember-help" className="mt-1 text-xs leading-5 text-[#5B6475]">
                                {remember
                                    ? "Stays signed in for 30 days and remembers your email. Your browser can save the password. Don't tick this on a shared computer."
                                    : "Tick to stay signed in for 30 days on this device."}
                            </p>
                        </motion.div>

                        <motion.button
                            custom={2}
                            variants={fieldVariants}
                            initial="hidden"
                            animate="visible"
                            type="submit"
                            disabled={loading}
                            whileHover={{ y: -1 }}
                            whileTap={{ y: 0, scale: 0.99 }}
                            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0F3D91] py-3.5 font-medium text-white transition-colors duration-300 hover:bg-[#1E4FB4] disabled:cursor-not-allowed disabled:bg-[#0F3D91]/40"
                        >
                            {loading && (
                                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-[#F3F6FB]" />
                            )}
                            {loading ? "Signing in..." : "Sign in"}
                        </motion.button>
                    </form>

                    {/* Footer */}
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={{ duration: 0.6, delay: 0.5 }}
                        className="mt-12 border-t border-[#0F172A]/10 pt-7"
                    >
                        <p className="text-center text-xs tracking-wide text-[#5B6475]/70">
                            Authorized personnel only
                        </p>
                    </motion.div>
                </div>
            </div>

            {/* Right — expedition panel */}
            <div className="relative hidden overflow-hidden rounded-[32px] bg-[#0F3D91] lg:my-4 lg:mr-4 lg:block lg:flex-1">
                <div className="absolute inset-0 bg-gradient-to-br from-[#1E4FB4] via-[#0F3D91] to-[#0B2A66]" />

                {/* Decorative contour lines */}
                <svg
                    className="absolute inset-0 h-full w-full opacity-70"
                    viewBox="0 0 600 800"
                    preserveAspectRatio="xMidYMid slice"
                    fill="none"
                    aria-hidden="true"
                >
                    {[
                        "M-20 140 C 120 100, 220 200, 340 150 S 560 120, 640 170",
                        "M-20 230 C 100 190, 240 280, 360 235 S 560 210, 640 260",
                        "M-20 320 C 140 275, 230 360, 380 320 S 560 300, 640 350",
                        "M-20 420 C 120 470, 260 400, 400 450 S 560 480, 640 430",
                        "M-20 520 C 140 560, 250 500, 390 540 S 560 570, 640 520",
                        "M-20 610 C 130 650, 260 600, 400 640 S 560 660, 640 620",
                    ].map((path, index) => (
                        <motion.path
                            key={path}
                            d={path}
                            stroke={
                                index === 2
                                    ? "rgba(255,255,255,0.6)"
                                    : "rgba(255,255,255,0.14)"
                            }
                            strokeWidth={index === 2 ? 1.6 : 1}
                            initial={{ pathLength: 0, opacity: 0 }}
                            animate={{ pathLength: 1, opacity: 1 }}
                            transition={{
                                duration: 1.8,
                                ease: EASE,
                                delay: 0.2 + index * 0.12,
                            }}
                        />
                    ))}
                </svg>

                {/* Decorative location marker */}
                <div
                    className="absolute"
                    style={{ top: "34%", left: "62%" }}
                    aria-hidden="true"
                >
                    <motion.span
                        initial={{ scale: 0 }}
                        animate={{ scale: [0, 1.6, 1] }}
                        transition={{
                            duration: 0.6,
                            ease: EASE,
                            delay: 1.1,
                        }}
                        className="absolute inset-0 h-2.5 w-2.5 rounded-full bg-white/40"
                    />
                    <motion.span
                        initial={{ scale: 0 }}
                        animate={{ scale: 1 }}
                        transition={{
                            duration: 0.4,
                            ease: EASE,
                            delay: 1.2,
                        }}
                        className="relative block h-2.5 w-2.5 rounded-full bg-white ring-4 ring-white/20"
                    />
                </div>

                {/* Panel copy */}
                <div className="relative z-10 flex h-full items-center p-10 xl:p-14">
                    <motion.div
                        initial={{ opacity: 0, y: 16 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{
                            duration: 0.7,
                            ease: EASE,
                            delay: 0.6,
                        }}
                    >
                        <p className="mb-4 text-[11px] uppercase tracking-[0.35em] text-white/70">
                            Current Expedition
                        </p>

                        <h2 className="mb-6 font-serif text-5xl leading-tight text-white">
                            Chart every
                            <br />
                            journey.
                        </h2>

                        <p className="max-w-sm text-lg leading-relaxed text-white/75">
                            One basecamp for bookings, guests, and every trip
                            your team runs.
                        </p>

                        <div className="mt-14 space-y-5">
                            {[
                                "Real-time analytics",
                                "Customer management",
                                "Content control",
                            ].map((label, index) => (
                                <motion.div
                                    key={label}
                                    initial={{ opacity: 0, x: -12 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    transition={{
                                        duration: 0.5,
                                        ease: EASE,
                                        delay: 1 + index * 0.1,
                                    }}
                                    className="flex items-center gap-4"
                                >
                                    <span className="flex h-8 w-8 items-center justify-center rounded-full border border-white/30 bg-white/10 text-white">
                                        <svg
                                            width="14"
                                            height="14"
                                            viewBox="0 0 24 24"
                                            fill="none"
                                            stroke="currentColor"
                                            strokeWidth="2.2"
                                            aria-hidden="true"
                                        >
                                            <path d="M20 6 9 17l-5-5" />
                                        </svg>
                                    </span>
                                    <span className="text-white/85">
                                        {label}
                                    </span>
                                </motion.div>
                            ))}
                        </div>
                    </motion.div>
                </div>
            </div>
        </div>
    );
}