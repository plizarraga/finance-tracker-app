import { Hono } from "hono";
import type { AppEnv } from "../config/env.ts";

/**
 * Archivos con hash del build. Si uno ya no existe, `ASSETS` devuelve el `index.html` y el navegador
 * intentaría correr HTML como JavaScript: aquí se vuelve un 404 que no se guarda.
 */
export const assetsRoutes = new Hono<AppEnv>().get("/*", async (c) => {
  const res = await c.env.ASSETS.fetch(c.req.url, { headers: c.req.raw.headers });
  // Se copia porque las cabeceras de `ASSETS` son de solo lectura y falta agregar las de seguridad.
  if (!res.headers.get("content-type")?.includes("text/html")) {
    return new Response(res.body as BodyInit | null, {
      status: res.status,
      headers: new Headers(res.headers as unknown as HeadersInit),
    });
  }
  c.header("cache-control", "no-store");
  return c.text("No existe", 404);
});
