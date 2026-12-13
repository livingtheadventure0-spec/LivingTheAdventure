import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

// https://vitejs.dev/config/
// The small script in index.html needs the server's address too (same default as src/api/config.js).
const apiBase = (mode) => (loadEnv(mode, import.meta.dirname).VITE_API_BASE_URL || "https://living-the-adventure.vercel.app").replace(/\/+$/, "");

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    { name: "api-address-in-html", transformIndexHtml: (html) => html.replace("__API_BASE_URL__", apiBase(mode)) },
  ],
  build: {
    outDir: "dist",
    sourcemap: true,
  },
  base: "/",
  // This proxy is only for the local development server.
  // It will not be used in the production build on Vercel.
  // Vercel uses the `vercel.json` file for production routing.
  server: {
    proxy: {
      "/api": {
        // Your backend server running locally
        target: "http://localhost:8000",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
    },
  },
}));
