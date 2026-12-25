import { defineConfig } from "@playwright/test";
import base from "./playwright.config.ts";

/** Las capturas de todas las pantallas, para el lienzo de diseño. No son pruebas: `pnpm test:e2e` no las corre. */
export default defineConfig({
  ...base,
  timeout: 40_000,
  use: { ...base.use, trace: "off", screenshot: "only-on-failure" },
  projects: (base.projects ?? [])
    .filter(({ name }) => name !== "passkeys")
    .map((project) =>
      project.name === "app" ? { ...project, testMatch: "captures/*.capture.ts" } : project,
    ),
});
