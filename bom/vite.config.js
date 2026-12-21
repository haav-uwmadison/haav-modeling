import { fileURLToPath, URL } from "node:url";
import { resolve } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  build: { rollupOptions: { input: { bom: resolve(import.meta.dirname, "index.html"), process: resolve(import.meta.dirname, "process/index.html") } } },
});
