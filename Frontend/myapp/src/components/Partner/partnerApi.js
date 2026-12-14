// The travel partner's dashboard: talks to Backend/vendors/partner_api.py
import axios from "axios";
import { apiUrl } from "../../api/config.js";

const call = async (user, method, path, data) => {
    const headers = { Authorization: `Bearer ${await user.getIdToken()}` };
    return (await axios({ method, url: apiUrl(`/partner${path}`), data, headers })).data;
};

export const fetchDashboard = (user) => call(user, "get", "/dashboard");
export const saveTraveller = (user, id, body) => call(user, "put", `/bookings/${id}/traveller`, body);
export const fetchReminder = (user, id) => call(user, "get", `/bookings/${id}/reminder`);
export const markReminded = (user, id) => call(user, "post", `/bookings/${id}/reminded`);
export const fetchMessages = (user) => call(user, "get", "/messages");
export const sendMessage = (user, body) => call(user, "post", "/messages", body);

/** 10 digits, with or without +91 / 0 in front. The server checks it again. */
export const validPhone = (value) => /^(?:\+?91|0)?[1-9]\d{9}$/.test(String(value).replace(/[\s()-]/g, ""));

export const shortId = (id) => String(id).slice(0, 8).toUpperCase();
export const people = (n) => `${n} ${Number(n) === 1 ? "person" : "people"}`;

const date = (value) => {
    const d = new Date(String(value || "").length === 10 ? `${value}T00:00:00` : value);
    return value && !Number.isNaN(d.getTime()) ? d : null;
};
export const day = (value, options = {}) => date(value)?.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric", ...options }) || "Date to be confirmed";
export const dayTime = (value) => date(value)?.toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }) || "Time to be confirmed";
