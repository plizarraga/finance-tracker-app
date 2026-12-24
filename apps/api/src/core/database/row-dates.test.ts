import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { createUser, signIn } from "../../features/auth/test/auth.ts";
import { createLedger } from "../../features/movements/test/ledger.ts";
import { runDailyTask } from "../../features/notifications/test/daily-task.ts";
import { createNotifications } from "../../features/notifications/test/notifications.ts";
import { createPhone, type Phone } from "../../features/notifications/test/phone.ts";
import {
  type PushService,
  stubPushService,
} from "../../features/notifications/test/push-service.ts";
import { buildJpeg } from "../../features/profile/test/jpeg.factory.ts";
import { photoOf } from "../../features/profile/test/photo.ts";
import { templatesOf } from "../../features/templates/test/templates-of.ts";
import { signedInClient } from "../../test/client.ts";

const FIRST = Date.parse("2026-03-10T18:00:00Z");
const LATER = Date.parse("2026-03-11T18:00:00Z");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: FIRST });
});
afterEach(() => {
  vi.useRealTimers();
});

/** Las fechas de las filas de una tabla. La API no las enseña. */
const datesOf = async (table: string, columns = "created_at") =>
  (await env.DB.prepare(`SELECT ${columns} FROM ${table}`).all()).results;

test("los intentos de entrar guardan cuándo se creó su fila, los de la cuenta y los de la IP", async () => {
  await createUser();
  const before = Date.now();

  await signIn({ password: "otra-clave-cualquiera" });

  // Una fila la escribe la app y la otra, Better Auth.
  const rows = await env.DB.prepare(
    "SELECT key LIKE 'account:%' AS own, created_at AS createdAt FROM rate_limit ORDER BY own",
  ).all<{ own: number; createdAt: number }>();
  expect(rows.results.map(({ own }) => own)).toEqual([0, 1]);
  expect(rows.results.every(({ createdAt }) => createdAt >= before)).toBe(true);
});

test("la foto de perfil conserva cuándo se creó y dice cuándo cambió", async () => {
  const photo = photoOf(await signedInClient("ana"));
  await photo.save(buildJpeg());
  vi.setSystemTime(LATER);

  await photo.save(buildJpeg({ bytes: 3_000 }));

  expect(await datesOf("profile_photos", "created_at, updated_at")).toEqual([
    { created_at: FIRST, updated_at: LATER },
  ]);
});

test("las preferencias de avisos conservan cuándo se crearon y dicen cuándo cambiaron", async () => {
  const notifications = createNotifications(await signedInClient("ana"));
  await notifications.prefer({ templates: false });
  vi.setSystemTime(LATER);

  await notifications.prefer({ templates: true });

  expect(await datesOf("notification_preferences", "created_at, updated_at")).toEqual([
    { created_at: FIRST, updated_at: LATER },
  ]);
});

describe("un aviso pendiente", () => {
  /** Las 9:00 en la zona del teléfono, y la hora siguiente. */
  const NINE = "2026-03-11T16:00:00Z";
  const TEN = "2026-03-11T17:00:00Z";

  let push: PushService;
  let phone: Phone;
  beforeEach(async () => {
    push = stubPushService();
    const ana = await signedInClient("ana");
    await templatesOf(await createLedger(ana)).createMonthly("2026-03-11");
    phone = await createPhone("America/Hermosillo");
    await createNotifications(ana).prepareActive(phone.device);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  test("guarda cuándo se decidió", async () => {
    // Corta la tarea entre decidir y sacarlo: si no, sale en la misma corrida y no se alcanza a ver.
    await env.DB.prepare(
      `CREATE TRIGGER cut BEFORE DELETE ON pending_notices
       BEGIN SELECT RAISE(ABORT, 'tarea cortada'); END`,
    ).run();

    await expect(runDailyTask(NINE)).rejects.toThrow("tarea cortada");

    expect(await datesOf("pending_notices")).toEqual([{ created_at: Date.parse(NINE) }]);
  });

  test("que no salió guarda cuándo regresó a la espera", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    push.answer(phone, () => new Response(null, { status: 500 }));
    await runDailyTask(NINE);

    await runDailyTask(TEN);

    expect(await datesOf("pending_notices")).toEqual([{ created_at: Date.parse(TEN) }]);
  });
});
