import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  // The browser calls /api on this same origin; Vite forwards it to the
  // backend. Same origin is what lets the login live in an httpOnly cookie
  // (ADR 0005). Vercel and nginx do the same forwarding in production.
  server: {
    proxy: {
      "/api": loadEnv(mode, ".", "").API_PROXY_TARGET || "http://localhost:8081",
    },
  },
}));
