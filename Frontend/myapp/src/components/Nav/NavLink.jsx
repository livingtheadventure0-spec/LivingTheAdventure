import { motion } from 'motion/react';

// One side-menu row. The page you are on gets a yellow icon and a yellow bar on the
// left edge; the bar slides between rows when you change page.
const NavLink = ({ icon, label, active = false, hint }) => (
    <div
        className={`
            group/navitem relative flex h-12 w-full [@media(max-height:720px)]:h-10 items-center justify-start
            rounded-full bg-transparent px-0
            transition-colors duration-300 ease-out
            ${active ? 'text-amber-300' : 'text-white/60 hover:text-white focus-within:text-white'}
            motion-reduce:transition-none
        `}
    >
        {active && (
            <motion.span
                layoutId="sidebar-active-bar"
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                aria-hidden="true"
                className="absolute -left-2 top-1/2 h-6 w-[3px] -translate-y-1/2 rounded-r-full bg-amber-300 shadow-[0_0_10px_rgba(252,211,77,0.6)]"
            />
        )}
        {/* Smoke: soft yellow puffs that drift and swirl behind the chosen icon. */}
        {active && (
            <span aria-hidden="true" className="nav-smoke">
                <span /><span /><span />
            </span>
        )}
        <span
            className={`
                relative z-10 flex h-10 w-10 shrink-0 items-center justify-center
                rounded-full
                transition-[color,transform,background-color] duration-300 ease-out
                ${active ? 'bg-transparent' : 'bg-transparent group-hover/navitem:scale-110 group-hover/navitem:text-white'}
                group-active/navitem:scale-95
                motion-reduce:transition-none motion-reduce:transform-none
            `}
        >
            {icon}
        </span>
        <span
            className={`
                pointer-events-none absolute left-[58px] flex items-center gap-2 whitespace-nowrap
                text-sm tracking-[0.01em]
                ${active ? 'font-semibold text-amber-300' : 'font-medium text-white'}
                opacity-0 translate-x-[-5px]
                transition-[opacity,transform] duration-300 ease-out
                group-hover/sidebar:translate-x-0 group-hover/sidebar:opacity-100
                group-focus-within/sidebar:translate-x-0 group-focus-within/sidebar:opacity-100
                motion-reduce:transition-none
            `}
        >
            {active ? <span className="nav-smoke-text">{label}</span> : label}
            {hint && (
                <kbd className="rounded-md border border-white/15 bg-white/5 px-1.5 py-0.5 font-sans text-[10.5px] font-medium text-white/55">
                    {hint}
                </kbd>
            )}
        </span>
        {/* Soft white glow on hover only; no pill, border, or filled box. */}
        <span
            aria-hidden="true"
            className="
                pointer-events-none absolute left-0 top-1/2 h-9 w-10 -translate-y-1/2
                rounded-full bg-white/10 blur-md
                opacity-0 transition-opacity duration-300
                group-hover/navitem:opacity-100
                motion-reduce:transition-none
            "
        />
    </div>
);
export default NavLink;
