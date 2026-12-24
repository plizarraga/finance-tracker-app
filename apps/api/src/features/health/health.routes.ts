import { Hono } from "hono";
import type { AppEnv } from "../../core/config/env.ts";

export const healthRoutes = new Hono<AppEnv>().get("/", (c) =>
  c.json({
    status: "ok",
    environment: c.env.ENVIRONMENT,
    commit: c.env.COMMIT_SHA ?? "desconocido",
    version: c.env.APP_VERSION ?? null,
  }),
);
