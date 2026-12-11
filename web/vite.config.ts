/// <reference types="vitest/config" />
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  server: {
    // em dev, /api vai para a API Node na porta 3000
    proxy: { "/api": { target: process.env.API_URL ?? "http://localhost:3000", rewrite: (p) => p.replace(/^\/api/, "") } },
  },
  test: { environment: "jsdom", setupFiles: ["./src/setupTests.ts"] },
});
