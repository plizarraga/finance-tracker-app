import { env, exports } from "cloudflare:workers";
import { expect, test } from "vite-plus/test";
import { app } from "../../app.ts";

test("GET /health dice ambiente, commit y versión, y nada más", async () => {
  const res = await exports.default.fetch("http://app.test/health");

  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({
    status: "ok",
    environment: "local",
    commit: "local",
    version: null,
  });
});

test("GET /health dice la versión que puso el despliegue", async () => {
  const res = await app.request("/health", {}, { ...env, APP_VERSION: "v1.0.0+3" });

  expect(await res.json()).toMatchObject({ version: "v1.0.0+3" });
});
