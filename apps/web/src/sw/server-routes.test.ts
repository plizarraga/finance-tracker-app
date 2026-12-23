import { expect, test } from "vite-plus/test";
import { SERVER_ROUTES } from "./server-routes.ts";

const isAnsweredByServer = (path: string) => SERVER_ROUTES.some((route) => route.test(path));

test.each(["/api/v1/accounts", "/health", "/assets/app.js", "/mcp"])(
  "el service worker deja %s al servidor",
  (path) => {
    expect(isAnsweredByServer(path)).toBe(true);
  },
);

test.each(["/", "/cuentas", "/mcpx"])("el service worker contesta %s con la app", (path) => {
  expect(isAnsweredByServer(path)).toBe(false);
});
