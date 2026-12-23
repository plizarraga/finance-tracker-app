import { exports } from "cloudflare:workers";
import { expect, test } from "vite-plus/test";

test("GET /health dice ambiente y commit, y nada más", async () => {
  const res = await exports.default.fetch("http://app.test/health");

  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ status: "ok", environment: "local", commit: "local" });
});
