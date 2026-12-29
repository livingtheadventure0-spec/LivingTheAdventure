import { tabOfType, useTabs } from "../../tabs/tabs.js";

/**
 * Which menu page this is ("Treks"), at the top of its banner, with the menu's own icon and name.
 * `afterBack`: on a page with the back button, which stands before it on bigger screens.
 */
export default function MenuName({ type, tab: own, afterBack = false }) {
    const { tabs } = useTabs();
    const tab = own || tabOfType(type, tabs);
    if (!tab) return null;
    const { Icon } = tab;

    return (
        <p className={`pointer-events-none absolute left-[4.25rem] top-3 z-40 flex h-12 items-center gap-2 font-semibold text-white [text-shadow:0_1px_8px_rgba(0,0,0,0.8)] sm:top-4 sm:h-10 sm:gap-2.5 ${afterBack ? "sm:left-[136px]" : "sm:left-[88px]"}`}>
            <Icon aria-hidden="true" className="h-[18px] w-[18px] shrink-0 text-amber-300 drop-shadow-[0_1px_4px_rgba(0,0,0,0.8)] sm:h-5 sm:w-5" />
            {/* The short name on phones, where the sign-in buttons are close. */}
            <span className="-m-2 max-w-[7.5rem] truncate p-2 text-base sm:hidden">{tab.short || tab.name}</span>
            <span className="hidden text-xl sm:inline">{tab.name}</span>
        </p>
    );
}
