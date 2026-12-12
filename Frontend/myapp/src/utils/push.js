// Phone notifications ("Event booked"). The Firebase messaging code is only
// downloaded when someone allows notifications.
import axios from "axios";
import { apiUrl } from "../api/config.js";
import { isInstalled } from "./installApp.js";

const TOKEN_KEY = "lta_push_token";

const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

// iPad Safari calls itself a Mac, so look for touch as well.
const isApple = () => /iphone|ipad|ipod/i.test(navigator.userAgent)
    || (/macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/**
 * "ask": can be switched on here; "on": allowed; "blocked": the customer said no;
 * "install": iPhone, works only from the Home Screen app; "none": not possible here.
 */
export function pushState() {
    if (!supported()) return isApple() && !isInstalled() ? "install" : "none";
    if (Notification.permission === "granted") return "on";
    return Notification.permission === "denied" ? "blocked" : "ask";
}

async function post(user, path, body) {
    const idToken = await user.getIdToken();
    const { data } = await axios.post(apiUrl(path), body, { headers: { Authorization: `Bearer ${idToken}` }, timeout: 15000 });
    return data;
}

async function register(user, bookingId) {
    const [{ getMessaging, getToken }, { auth }] = await Promise.all([
        import("firebase/messaging"),
        import("../Authentication/firebase.js"),
    ]);
    await navigator.serviceWorker.register("/push-sw.js");
    const serviceWorkerRegistration = await navigator.serviceWorker.ready;
    const token = await getToken(getMessaging(auth.app), { serviceWorkerRegistration });
    if (!token) throw new Error("No notification token");
    const result = await post(user, "/push/devices", { token, ...(bookingId ? { booking_id: bookingId } : {}) });
    localStorage.setItem(TOKEN_KEY, token);
    return result;
}

/** Ask to allow notifications (must be called from a tap). Returns the new state. */
export async function enablePush(user, bookingId) {
    const answer = await Notification.requestPermission();
    if (answer !== "granted") return pushState();
    await register(user, bookingId);
    return "on";
}

/** Already allowed: make sure our server still knows this device. Never throws. */
export async function refreshPush(user) {
    try {
        if (user && pushState() === "on") await register(user);
    } catch (err) {
        console.warn("Notifications not refreshed", err);
    }
}

/** Signing out: this device stops getting that customer's notifications. Never throws. */
export async function forgetPush(user) {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token || !user) return;
    localStorage.removeItem(TOKEN_KEY);
    try {
        await post(user, "/push/devices/remove", { token });
    } catch (err) {
        console.warn("Notifications not switched off", err);
    }
}
