import { exports } from "cloudflare:workers";
import { describe, expect, test } from "vite-plus/test";

const get = (path: string) => exports.default.fetch(`http://app.test${path}`);

describe("archivos de la app", () => {
  test("sirve un archivo con hash que existe", async () => {
    const res = await get("/assets/app-abc123.js");

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("javascript");
  });

  test("un archivo con hash que ya no existe responde 404, no el index.html", async () => {
    const res = await get("/assets/app-viejo.js");

    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).not.toContain("text/html");
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});
