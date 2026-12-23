import { createMiddleware } from "hono/factory";

/** Ninguna respuesta de la API se guarda en el navegador ni en el camino. */
export const noStore = createMiddleware(async (c, next) => {
  await next();
  c.header("cache-control", "no-store");
});
