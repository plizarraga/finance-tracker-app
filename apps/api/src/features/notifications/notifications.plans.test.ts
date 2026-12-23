import { env } from "cloudflare:workers";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { findScans, queriesOn, recordQueries } from "../../test/record-queries.ts";
import { createMarchCard } from "../cards/test/march-card.ts";
import { recorderOf } from "../mcp/test/recorder.ts";
import { createLedger } from "../movements/test/ledger.ts";
import { templatesOf } from "../templates/test/templates-of.ts";
import { runDailyTask } from "./test/daily-task.ts";
import { createNotifications } from "./test/notifications.ts";
import { createPhone } from "./test/phone.ts";
import { type PushService, stubPushService } from "./test/push-service.ts";

const { db, queries } = recordQueries(env.DB);
/** Con los alias que usan sus consultas. */
const MONEY_TABLES = [
  "accounts",
  "a",
  "card_statements",
  "cs",
  "last",
  "categories",
  "c",
  "month_closings",
  "mc",
  "movements",
  "m",
  "templates",
  "t",
];
const NOTIFICATION_TABLES = ["push_devices", "notification_preferences", "daily_notices_sent"];

let push: PushService;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-03-27T18:00:00Z") });
  push = stubPushService();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("nada de lo que se hace desde la app o un asistente recorre las tablas de avisos", async () => {
  const ana = await signedInClient("ana", db);
  const claude = await recorderOf(await createLedger(ana), { db });
  const notifications = createNotifications(ana);
  queries.clear();

  await notifications.prepareActive((await createPhone()).device);
  await notifications.prefer({ templates: true });
  await notifications.sendTest();
  await claude.recorded();
  await notifications.deactivate();
  const own = queriesOn(queries, NOTIFICATION_TABLES);

  expect(push.urls()).toHaveLength(2);
  expect(await findScans(env.DB, own, [...NOTIFICATION_TABLES, "d", "p", "u"])).toEqual([]);
});

/** Deja a esa persona con los tres avisos para el 1 de abril. */
const prepareEverything = async (name: string) => {
  const client = await signedInClient(name);
  const my = await createLedger(client);
  await templatesOf(my).createMonthly("2026-04-01");
  const card = await createMarchCard(my);
  await card.prepareCaptured(1_000, { today: "2026-03-27", dueDate: "2026-04-01" });
  await createNotifications(client).prepareActive((await createPhone()).device);
};

test("la tarea del día no recorre completas las cuentas, los movimientos ni las plantillas", async () => {
  await prepareEverything("ana");
  await prepareEverything("beto");
  queries.clear();

  await runDailyTask("2026-04-01T16:00:00Z", { bindings: { DB: db } });

  expect(push.urls()).toHaveLength(6);
  expect(await findScans(env.DB, queries, MONEY_TABLES)).toEqual([]);
});
