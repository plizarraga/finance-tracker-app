import { PHOTO_TYPE } from "contract";
import { Hono } from "hono";
import type { SessionEnv } from "../auth/middleware/require-session.middleware.ts";
import { deletePhoto, findPhoto } from "./profile.repository.ts";
import { changePhoto } from "./profile.service.ts";

// Siempre la de quien tiene la sesión: ninguna ruta recibe de quién es. La foto viaja como archivo, no en JSON.
export const profileRoutes = new Hono<SessionEnv>()
  .get("/photo", async (c) => {
    const jpeg = await findPhoto(c.env.DB, c.var.user.id);
    return jpeg ? c.body(jpeg, 200, { "content-type": PHOTO_TYPE }) : c.body(null, 204);
  })
  .put("/photo", async (c) => {
    const upload = { type: c.req.header("content-type"), bytes: await c.req.arrayBuffer() };
    await changePhoto(c.env.DB, c.var.user.id, upload);
    return c.body(null, 204);
  })
  .delete("/photo", async (c) => {
    await deletePhoto(c.env.DB, c.var.user.id);
    return c.body(null, 204);
  });
