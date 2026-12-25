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
