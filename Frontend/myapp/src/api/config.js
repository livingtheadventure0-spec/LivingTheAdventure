// Central place to configure backend API base URL.
// Supports Vite env override via VITE_API_BASE_URL.

// The API answers on the website's own address, under /api (see infra/README.md).
const DEFAULT_API_BASE_URL = "/api";

export const API_BASE_URL = (import.meta.env?.VITE_API_BASE_URL || DEFAULT_API_BASE_URL).replace(/\/+$/, "");

export function apiUrl(path = "") {
  const p = String(path);
  if (/^https?:\/\//.test(p)) return p;
  if (!p) return API_BASE_URL;
  return `${API_BASE_URL}/${p.replace(/^\/+/, "")}`;
}

