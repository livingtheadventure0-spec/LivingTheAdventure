import axios from "axios";
import { jwtDecode } from "jwt-decode";
import { clearSession } from "./session";

// Running on this computer: go through the local server (vite.config.js),
// because the backend only accepts browser requests from known sites.
const BASE_URL = import.meta.env.DEV ? "/backend" : "https://living-the-adventure.vercel.app";

const API = axios.create({ baseURL: BASE_URL });

// For pages used while signed out (forgot password): no login token, no redirects.
export const PublicAPI = axios.create({ baseURL: BASE_URL });

// Request Interceptor
API.interceptors.request.use(
  (config) => {
    // Admins must see their edits immediately, so skip the public CDN cache.
    if ((config.method || "get").toLowerCase() === "get") {
      config.params = { ...config.params, _: Date.now() };
    }

    // Signing in never needs (or should be blocked by) an old saved token.
    if ((config.url || "").includes("/admin/login")) {
      localStorage.removeItem("admin_token");
      return config;
    }

    const token = localStorage.getItem("admin_token");

    if (token) {
      try {
        const decoded = jwtDecode(token);

        // Check if token is expired
        if (decoded.exp * 1000 < Date.now()) {
          clearSession();
          window.location.replace("/");
          return Promise.reject(new Error("Token expired"));
        }

        // Send token to backend
        config.headers.token = token;
        // OR if your backend expects Bearer:
        // config.headers.Authorization = `Bearer ${token}`;
      } catch (err) {
        clearSession();
        window.location.replace("/");
        return Promise.reject(new Error("Invalid token"));
      }
    }

    return config;
  },
  (error) => Promise.reject(error),
);

// Response Interceptor
API.interceptors.response.use(
  (response) => response,
  (error) => {
    // A wrong password on the sign-in page is a 401 too: show the message, don't reload.
    const isLogin = (error.config?.url || "").includes("/admin/login");
    if (error.response?.status === 401 && !isLogin) {
      clearSession();
      sessionStorage.clear();
      window.location.replace("/");
    }

    return Promise.reject(error);
  },
);

export default API;
