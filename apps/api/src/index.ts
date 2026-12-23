import { app } from "./app.ts";
import type { Env } from "./core/config/env.ts";
import { readVapid } from "./core/web-push/vapid.ts";
import { sendDailyNotices } from "./features/notifications/daily-notices.service.ts";

export default {
  fetch: app.fetch,
  /** Cada hora (`triggers` en `wrangler.jsonc`), porque las 9:00 de cada dispositivo llegan a distinta hora. */
  async scheduled({ scheduledTime }: { scheduledTime: number }, env: Env, _ctx: unknown) {
    const vapid = readVapid(env);
    if (vapid) await sendDailyNotices(env.DB, vapid, new Date(scheduledTime));
  },
};
