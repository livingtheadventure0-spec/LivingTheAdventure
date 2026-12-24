import process from "node:process";
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const target = process.env.ADMIN_API_TARGET || 'https://admin.livingtheadventure.in'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Local only: pass /backend/* to the live backend from the dev server.
    proxy: {
      // Set ADMIN_API_TARGET=http://127.0.0.1:8000 to use a backend running on this computer.
      '/backend': {
        target,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/backend/, /localhost|127\.0\.0\.1/.test(target) ? '' : '/api'),
      },
    },
  },
})
