import { fileURLToPath, URL } from "node:url";
import { resolve } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Where this build runs: Vercel sets VERCEL_ENV while building. Anything else that builds (and any build whose environment
// is unknown) counts as live: made-up sample data is allowed only in development and previews.
export default defineConfig(({ command }) => ({
  define: { __DEPLOY_ENV__: JSON.stringify(process.env.VERCEL_ENV || (command === "serve" ? "development" : "")) },
  server: { proxy: { "/api": process.env.PLAN_API || "http://127.0.0.1:8791" } },  // `npm run dev` + `npm run dev:api` (a throwaway database with made-up data)
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  build: { rollupOptions: { input: { bom: resolve(import.meta.dirname, "index.html"), process: resolve(import.meta.dirname, "process/index.html") } } },
}));
