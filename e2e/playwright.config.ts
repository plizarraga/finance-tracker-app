import { defineConfig, devices } from "@playwright/test";
import { PORTS } from "../scripts/ports.ts";
import { WRANGLER_PROCESS } from "./support/database.ts";
import { SESSION_FILE } from "./support/user.ts";

// La IP, no `localhost`: con un nombre, cada `route.fetch` lo busca en IPv6 e IPv4, y a veces Node deja una de
// las dos búsquedas en su cola hasta que llega otra. La petición no sale y la prueba falla al azar.
const baseURL = `http://127.0.0.1:${PORTS.e2e}`;

const PASSKEYS = "passkeys/*.spec.ts";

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
      testIgnore: PASSKEYS,
      dependencies: ["sesion"],
      use: { storageState: SESSION_FILE },
    },
    {
      // Con nombre, no con la IP: el navegador no crea passkeys para una IP.
      name: "passkeys",
      testMatch: PASSKEYS,
      use: { baseURL: `http://localhost:${PORTS.e2e}` },
    },
  ],
  webServer: {
    command: `node ../../e2e/support/serve.ts ${PORTS.e2e}`,
    ...WRANGLER_PROCESS,
    url: `${baseURL}/health`,
    timeout: 60_000,
    gracefulShutdown: { signal: "SIGTERM", timeout: 5_000 },
  },
});
