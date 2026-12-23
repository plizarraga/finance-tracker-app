import { createMiddleware } from "hono/factory";
import { errorBody } from "../errors/api-error.ts";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Rechaza lo que cambia datos si no viene de la propia app. Exige `Origin`: los navegadores siempre lo
 * mandan en esos métodos. El `csrf` de Hono no basta, porque deja pasar cualquier petición con JSON.
 */
export const sameOrigin = createMiddleware(async (c, next) => {
  const allowed =
    SAFE_METHODS.has(c.req.method) || c.req.header("origin") === new URL(c.req.url).origin;
  if (!allowed) return c.json(errorBody(403), 403);
  await next();
});
