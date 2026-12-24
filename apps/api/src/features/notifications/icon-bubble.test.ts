import { env } from "cloudflare:workers";
import type { D1Database } from "@cloudflare/workers-types";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { signedInClient, type TestClient } from "../../test/client.ts";
import { recorderOf } from "../mcp/test/recorder.ts";
import { createLedger, type Ledger } from "../movements/test/ledger.ts";
import { type LedgerTemplates, templatesOf } from "../templates/test/templates-of.ts";
import { prepareAprilFirst } from "./test/april-first.ts";
import { runDailyTask } from "./test/daily-task.ts";
import { createNotifications } from "./test/notifications.ts";
import { createPhone, type Phone } from "./test/phone.ts";
import { type PushService, stubPushService } from "./test/push-service.ts";

let push: PushService;
let ana: TestClient;
let my: Ledger;
let templates: LedgerTemplates;
let phone: Phone;
let notifications: ReturnType<typeof createNotifications>;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-03-27T18:00:00Z") });
  push = stubPushService();
  ana = await signedInClient("ana");
  my = await createLedger(ana);
  templates = templatesOf(my);
  phone = await createPhone("America/Hermosillo");
  notifications = createNotifications(ana);
  await notifications.prepareActive(phone.device);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** El número de cada mensaje, en los dos lugares donde viaja. `undefined` es que no lo trae. */
const bubbles = async (of = phone) =>
  (await push.messages(of)).map(({ app_badge, notification }) => [
    app_badge,
    notification.app_badge,
  ]);
/** Otro dispositivo de Ana, con su sesión y su zona. */
async function createOtherPhone(timeZone: string) {
  const other = await createPhone(timeZone);
  await createNotifications(await ana.openSession()).prepareActive(other.device);
  return other;
}

describe("los avisos del día", () => {
  test("los tres llevan cuántas plantillas tocan, no solo el de plantillas", async () => {
    await prepareAprilFirst(my);
    await templates.createMonthly("2026-03-20");
    await templates.createMonthly("2026-04-02");

    await runDailyTask("2026-04-01T16:00:00Z");

    expect(await bubbles()).toEqual([
      [2, 2],
      [2, 2],
      [2, 2],
    ]);
  });

  test("sin ninguna que toque llevan cero, para borrarlo", async () => {
    await runDailyTask("2026-04-01T16:00:00Z");

    expect(await bubbles()).toEqual([[0, 0]]);
  });

  test("con el aviso de plantillas apagado van sin número", async () => {
    await prepareAprilFirst(my);
    await notifications.prefer({ templates: false });

    await runDailyTask("2026-04-01T16:00:00Z");
    const messages = await push.messages(phone);

    expect(messages).toHaveLength(2);
    // Un `null` haría que el navegador rechazara el mensaje entero.
    expect(JSON.stringify(messages)).not.toContain("app_badge");
  });

  test("cada dispositivo cuenta con el día de su zona", async () => {
    const auckland = await createOtherPhone("Pacific/Auckland");
    await templates.createMonthly("2026-04-05");
    await templates.createMonthly("2026-04-06");

    // En Hermosillo son las 23:00 del 5; en Auckland, las 18:00 del 6.
    await runDailyTask("2026-04-06T06:00:00Z");

    expect(await bubbles()).toEqual([
      [1, 1],
      [1, 1],
    ]);
    expect(await bubbles(auckland)).toEqual([[2, 2]]);
  });

  test("lo de otra persona no cuenta", async () => {
    const beto = await signedInClient("beto");
    await createLedger(beto);
    const his = await createPhone();
    await createNotifications(beto).prepareActive(his.device);
    await templates.createMonthly("2026-04-01");

    await runDailyTask("2026-04-01T16:00:00Z");

    expect(await bubbles(his)).toEqual([[0, 0]]);
  });
});

describe("los avisos de los asistentes", () => {
  test("llevan cuántas tocan", async () => {
    await templates.createMonthly("2026-03-27");
    await templates.createMonthly("2026-03-28");
    const claude = await recorderOf(my);

    await claude.recorded();

    expect(await bubbles()).toEqual([[1, 1]]);
  });

  test("sin ninguna llevan cero", async () => {
    const claude = await recorderOf(my);

    await claude.recorded();

    expect(await bubbles()).toEqual([[0, 0]]);
  });

  test("con el aviso de plantillas apagado van sin número", async () => {
    await templates.createMonthly("2026-03-27");
    await notifications.prefer({ templates: false });
    const claude = await recorderOf(my);

    await claude.recorded();
    const messages = await push.messages(phone);

    expect(messages).toHaveLength(1);
    expect(JSON.stringify(messages)).not.toContain("app_badge");
  });

  test("cada dispositivo cuenta con el día de su zona, y dos en la misma no la duplican", async () => {
    const auckland = await createOtherPhone("Pacific/Auckland");
    const twin = await createOtherPhone("America/Hermosillo");
    await templates.createMonthly("2026-03-27");
    await templates.createMonthly("2026-03-28");
    const claude = await recorderOf(my);

    // El 27 a las 11:00 en Hermosillo ya es el 28 en Auckland.
    await claude.recorded();

    expect(await bubbles()).toEqual([[1, 1]]);
    expect(await bubbles(twin)).toEqual([[1, 1]]);
    expect(await bubbles(auckland)).toEqual([[2, 2]]);
  });

  test("si no se pudo contar, el aviso sale sin número", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const claude = await recorderOf(my, { db: failingToCount(env.DB) });

    await claude.recorded();

    expect(await push.inbox(phone)).toMatchObject([{ body: "Registró algo en tus movimientos." }]);
    expect(await bubbles()).toEqual([[undefined, undefined]]);
    expect(logged.mock.calls).toEqual([["No se contaron las plantillas", { reason: "Error" }]]);
  });
});

test("el de prueba también lo lleva", async () => {
  await templates.createMonthly("2026-03-27");

  await notifications.sendTest();

  expect(await bubbles()).toEqual([[1, 1]]);
});

/** La misma base, salvo que contar las plantillas que tocan falla. */
const failingToCount = (db: D1Database) =>
  new Proxy(db, {
    get(target, key) {
      if (key === "prepare")
        return (sql: string) => {
          if (/COUNT\(\*\)[\s\S]+templates/.test(sql)) throw new Error("Falló la base");
          return target.prepare(sql);
        };
      const value: unknown = Reflect.get(target, key, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
