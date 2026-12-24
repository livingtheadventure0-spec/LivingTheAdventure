import process from "node:process";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

// https://vitejs.dev/config/
// The small script in index.html needs the server's address too (same default as src/api/config.js).
const apiBase = (mode) => (loadEnv(mode, import.meta.dirname).VITE_API_BASE_URL || "/api").replace(/\/+$/, "");

const apiTarget = process.env.API_TARGET || "https://www.livingtheadventure.in";

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    { name: "api-address-in-html", transformIndexHtml: (html) => html
        .replace("__API_BASE_URL__", apiBase(mode))
        .replace("__MEDIA_ORIGIN__", process.env.MEDIA_ORIGIN || "https://dzpbfs54pvyl2.cloudfront.net") },
  ],
  build: {
    outDir: "dist",
    sourcemap: true,
  },
  base: "/",
  // Only for the local development server; on AWS, CloudFront sends /api to the backend.
  // Uses the live backend, unless API_TARGET=http://localhost:8000 names one on this computer.
  server: {
    proxy: {
      "/api": {
        target: apiTarget,
        changeOrigin: true,
        rewrite: (path) => (/localhost|127\.0\.0\.1/.test(apiTarget) ? path.replace(/^\/api/, "") : path),
      },
    },
  },
}));
