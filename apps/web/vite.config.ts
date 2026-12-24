import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig } from "vite-plus";
import { PORTS } from "../../scripts/ports.ts";

// `localhost`, no `127.0.0.1`, y sin `changeOrigin`: el Worker compara `Origin` con el host que recibe.
const worker = { target: `http://localhost:${PORTS.api}`, changeOrigin: false };

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      strategies: "injectManifest",
      srcDir: "src/sw",
      filename: "sw.ts",
      // La versión nueva espera a que la persona acepte: una recarga sola perdería lo que escribe.
      registerType: "prompt",
      injectRegister: false,
      manifest: false,
      injectManifest: { globPatterns: ["**/*.{js,css,html,svg,png,woff2,webmanifest}"] },
    }),
  ],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  server: {
    port: PORTS.web,
    strictPort: true,
    proxy: { "/api": worker, "/health": worker, "/mcp": worker },
  },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
    setupFiles: ["./src/test/setup.ts"],
  },
});
