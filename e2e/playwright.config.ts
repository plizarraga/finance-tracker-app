import { delimiter, resolve } from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { PORTS } from "../scripts/ports.ts";
import { SESSION_FILE } from "./support/user.ts";

// `localhost`, no `127.0.0.1`: el Worker compara `Origin` con el host que recibe.
const baseURL = `http://localhost:${PORTS.e2e}`;
const api = resolve(import.meta.dirname, "../apps/api");
const wrangler = resolve(api, "node_modules/.bin");

export default defineConfig({
  testDir: ".",
  forbidOnly: Boolean(process.env.CI),
  // Todas usan la misma base: en paralelo, una registraría lo que otra está mirando.
  workers: 1,
  // No corre nada a la vez: hace que `--shard` reparta por prueba. Por archivo, casi todas caen en la misma parte.
  fullyParallel: true,
  timeout: 20_000,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    ...devices["Desktop Chrome"],
    baseURL,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    locale: "es-MX",
    // Lo que se prueba es la app, no lo que guarda el service worker.
    serviceWorkers: "block",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "sesion", testMatch: "auth/*.setup.ts" },
    {
      name: "app",
      testMatch: "**/*.spec.ts",
      dependencies: ["sesion"],
      use: { storageState: SESSION_FILE },
    },
  ],
  webServer: {
    command: `node ../../e2e/support/serve.ts ${PORTS.e2e}`,
    cwd: api,
    env: {
      PATH: `${wrangler}${delimiter}${process.env.PATH ?? ""}`,
      WRANGLER_HIDE_BANNER: "true",
    },
    url: `${baseURL}/health`,
    timeout: 60_000,
    gracefulShutdown: { signal: "SIGTERM", timeout: 5_000 },
  },
});
