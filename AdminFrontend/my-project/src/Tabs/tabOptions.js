import {
    Bike, Camera, Car, Flame, Footprints, Luggage, Map as MapIcon, Mountain, School, Ship, Snowflake, Star, Tent, TentTree,
    TreePalm, TreePine, Users, Utensils, Waves, Wind,
} from "lucide-react";
import { useEffect, useState } from "react";
import API from "../api";

// Icons to choose from. The same names as ICONS in Frontend/myapp/src/tabs/tabs.js
// and Icon in Backend/website_tabs/api.py.
export const ICONS = {
    tent: { Icon: TentTree, label: "Tent" }, campfire: { Icon: Flame, label: "Campfire" }, water: { Icon: Waves, label: "Water" },
    boat: { Icon: Ship, label: "Boat" }, bike: { Icon: Bike, label: "Cycle" }, car: { Icon: Car, label: "Car" },
    camera: { Icon: Camera, label: "Camera" }, beach: { Icon: TreePalm, label: "Beach" }, snow: { Icon: Snowflake, label: "Snow" },
    star: { Icon: Star, label: "Star" }, map: { Icon: MapIcon, label: "Map" }, parachute: { Icon: Wind, label: "Air sports" },
    horse: { Icon: Footprints, label: "Riding" }, family: { Icon: Users, label: "Family" }, school: { Icon: School, label: "School" },
    food: { Icon: Utensils, label: "Food" },
};
// The website's own tabs.
const OWN_ICONS = { bag: Luggage, hike: Footprints, peak: Mountain, tree: TreePine };
export const iconOf = (tab) => OWN_ICONS[tab.icon] || (tab.builtin && tab.icon === "tent" ? Tent : ICONS[tab.icon]?.Icon) || Star;

export const SHAPES = { vertical: "Vertical posters", horizontal: "Horizontal posters" };
export const SIZES = [["small", "Small"], ["medium", "Medium"], ["large", "Large"]];
export const SITE = "https://www.livingtheadventure.in";

// The look of the tab and group forms.
export const inputClass = "w-full rounded-xl border border-[#E3E8F0] bg-white px-3.5 py-2.5 text-[#0F172A] placeholder:text-[#5B6475]/60 outline-none transition focus:border-[#1E4FB4] focus:ring-4 focus:ring-[#1E4FB4]/10";
export const chosen = (on) => (on ? "border-[#1E4FB4] bg-[#EAF0FB] text-[#0F3D91]" : "border-[#E3E8F0] bg-white text-[#334155] hover:border-[#1E4FB4]");
export const toolClass = "flex h-9 w-9 items-center justify-center rounded-lg text-[#5B6475] hover:bg-[#F3F6FB] hover:text-[#0F3D91] disabled:opacity-30 disabled:hover:bg-transparent";
export const counted = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

export const loadTabs = () => API.get("/tabs/all").then(({ data }) => data.tabs || []);

/** The tabs added in the Tab manager (e.g. Camping), for lists of event types. Empty until loaded, or if it fails. */
export function useAddedTabs() {
    const [tabs, setTabs] = useState([]);
    useEffect(() => {
        let active = true;
        loadTabs().then((list) => { if (active) setTabs(list.filter((tab) => !tab.builtin)); }).catch(() => { /* the usual types still work */ });
        return () => { active = false; };
    }, []);
    return tabs;
}

const TYPE_NAMES = { trip: "Tours", trek: "Treks", adventure: "Adventure", peak: "Peaks", special_event: "Special events", best_of_the_year: "Best of the year" };
/** Event type -> the name visitors see ("trek" -> "Treks"), with the team's own tabs. */
export function useTypeNames() {
    const added = useAddedTabs();
    return { ...TYPE_NAMES, ...Object.fromEntries(added.map((tab) => [tab.key, tab.name])) };
}
