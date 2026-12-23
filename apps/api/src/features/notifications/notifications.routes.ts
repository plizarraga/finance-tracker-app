import { pushDeviceSchema, updateNotificationPreferencesSchema } from "contract";
import { type Context, Hono } from "hono";
import { validate } from "../../core/middleware/validate.middleware.ts";
import { readVapid } from "../../core/web-push/vapid.ts";
import type { SessionEnv } from "../auth/middleware/require-session.middleware.ts";
import { deleteDevice, savePreferences, type SessionRef } from "./notifications.repository.ts";
import { activateDevice, getSettings, sendTestNotice } from "./notifications.service.ts";

const sessionOf = ({ var: { user, sessionId } }: Context<SessionEnv>): SessionRef => ({
  userId: user.id,
  sessionId,
});

const settingsOf = (c: Context<SessionEnv>) =>
  getSettings(c.env.DB, sessionOf(c), readVapid(c.env));

// Todas las que cambian algo responden cómo quedó. «Este dispositivo» es el de la sesión que llama.
export const notificationsRoutes = new Hono<SessionEnv>()
  .get("/", async (c) => c.json(await settingsOf(c)))
  .put("/device", validate("json", pushDeviceSchema), async (c) => {
    await activateDevice(c.env.DB, sessionOf(c), readVapid(c.env), c.req.valid("json"));
    return c.json(await settingsOf(c));
  })
  .delete("/device", async (c) => {
    await deleteDevice(c.env.DB, sessionOf(c));
    return c.json(await settingsOf(c));
  })
  .patch("/preferences", validate("json", updateNotificationPreferencesSchema), async (c) => {
    await savePreferences(c.env.DB, c.var.user.id, c.req.valid("json"));
    return c.json(await settingsOf(c));
  })
  .post("/test", async (c) => {
    await sendTestNotice(c.env.DB, sessionOf(c), readVapid(c.env));
    return c.body(null, 204);
  });
