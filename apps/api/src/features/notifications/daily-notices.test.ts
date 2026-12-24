import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { signedInClient, type TestClient } from "../../test/client.ts";
import { createMarchCard } from "../cards/test/march-card.ts";
import { createMarchClosing } from "../closings/test/march-closing.ts";
import { createLedger, type Ledger } from "../movements/test/ledger.ts";
import { type LedgerTemplates, templatesOf } from "../templates/test/templates-of.ts";
import { prepareAprilFirst } from "./test/april-first.ts";
import { runDailyTask } from "./test/daily-task.ts";
import { createNotifications } from "./test/notifications.ts";
import { createPhone, type Phone } from "./test/phone.ts";
import { type PushService, stubPushService } from "./test/push-service.ts";

/** Las 9:00 del 28 de marzo en Hermosillo (UTC−7), y otras horas de esos días. */
const MARCH_28_9AM = "2026-03-28T16:00:00Z";
const MARCH_28_8AM = "2026-03-28T15:00:00Z";
const MARCH_28_10AM = "2026-03-28T17:00:00Z";
const MARCH_29_9AM = "2026-03-29T16:00:00Z";
const MARCH_31_9AM = "2026-03-31T16:00:00Z";
const APRIL_1_9AM = "2026-04-01T16:00:00Z";
const APRIL_1_10AM = "2026-04-01T17:00:00Z";
const APRIL_5_9AM = "2026-04-05T16:00:00Z";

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

const titles = async (of = phone) => (await push.inbox(of)).map(({ title }) => title);

test("sin nada por hacer no llega ningún aviso", async () => {
  await templates.createMonthly("2026-03-29");

  await runDailyTask(MARCH_28_9AM);

  expect(push.urls()).toEqual([]);
});

describe("plantillas que tocan", () => {
  test("cuenta las de hoy y las atrasadas, y no las que faltan", async () => {
    await templates.createMonthly("2026-03-28");
    await templates.createMonthly("2026-03-10");
    await templates.createMonthly("2026-03-29");

    await runDailyTask(MARCH_28_9AM);

    expect(await push.messages(phone)).toEqual([
      {
        web_push: 8030,
        app_badge: 2,
        notification: {
          title: "Plantillas por registrar",
          body: "Tienes 2 plantillas que ya tocan.",
          navigate: "https://app.example.com/registrar",
          tag: "templates",
          lang: "es",
          app_badge: 2,
        },
      },
    ]);
  });

  test("una sola se dice en singular", async () => {
    await templates.createMonthly("2026-03-28");

    await runDailyTask(MARCH_28_9AM);

    expect(await push.inbox(phone)).toMatchObject([{ body: "Tienes una plantilla que ya toca." }]);
  });

  test("no cuenta la borrada", async () => {
    const removed = await templates.createMonthly("2026-03-28");
    await templates.remove(removed.id);

    await runDailyTask(MARCH_28_9AM);

    expect(push.urls()).toEqual([]);
  });

  test("cuenta las que usan una cuenta o una categoría archivada", async () => {
    const old = await my.category("Vieja");
    await templates.create({ ...templates.monthly("2026-03-28"), accountId: my.cash });
    await templates.create({ ...templates.monthly("2026-03-28"), categoryId: old });
    await my.accounts.archive(my.cash);
    await my.categories.archive(old);

    await runDailyTask(MARCH_28_9AM);

    expect(await push.inbox(phone)).toMatchObject([{ body: "Tienes 2 plantillas que ya tocan." }]);
  });
});

describe("pago de la tarjeta", () => {
  /** Compara el corte de marzo, que se paga a más tardar el 31. */
  const prepareStatement = async () => {
    const card = await createMarchCard(my);
    await card.prepareCaptured(30_000, { today: "2026-03-27" });
    return card;
  };

  test.each([
    [MARCH_28_9AM, "La fecha límite para pagarla es en 3 días."],
    [MARCH_31_9AM, "Hoy es la fecha límite para pagarla."],
  ])("avisa a las 9:00 de %s", async (at, body) => {
    await prepareStatement();

    await runDailyTask(at);

    expect(await push.inbox(phone)).toEqual([
      {
        title: "Pago de «Tarjeta»",
        body,
        navigate: `https://app.example.com/cuentas/tarjetas/${my.card}`,
        tag: `card-${my.card}`,
        lang: "es",
        app_badge: 0,
      },
    ]);
  });

  test("no avisa los días de en medio", async () => {
    await prepareStatement();

    await runDailyTask(MARCH_29_9AM);

    expect(push.urls()).toEqual([]);
  });

  test("con una parte pagada sigue avisando; ya pagada, no", async () => {
    const card = await prepareStatement();
    await card.pay("2026-03-27", 10_000);
    await runDailyTask(MARCH_28_9AM);
    await card.pay("2026-03-28", 20_000);

    await runDailyTask(MARCH_31_9AM);

    expect(await titles()).toEqual(["Pago de «Tarjeta»"]);
  });

  test("sin fecha límite guardada no avisa, aunque se deba", async () => {
    await createMarchCard(my);

    await runDailyTask("2026-04-04T16:00:00Z");

    expect((await my.balances()).Tarjeta).toBe(-30_000);
    expect(push.urls()).toEqual([]);
  });

  test("una tarjeta archivada no avisa", async () => {
    await prepareStatement();
    await my.accounts.archive(my.card);

    await runDailyTask(MARCH_28_9AM);

    expect(push.urls()).toEqual([]);
  });
});

describe("cierre de mes", () => {
  test.each([
    [APRIL_1_9AM, "Toca cerrar el mes", "Marzo de 2026 ya terminó. Cuadra tus cuentas y ciérralo."],
    [APRIL_5_9AM, "Falta cerrar el mes", "Marzo de 2026 sigue sin cerrar."],
  ])("avisa a las 9:00 de %s", async (at, title, body) => {
    await runDailyTask(at);

    expect(await push.inbox(phone)).toEqual([
      {
        title,
        body,
        navigate: "https://app.example.com/cuentas/cierre/2026-03",
        tag: "closing",
        lang: "es",
        app_badge: 0,
      },
    ]);
  });

  test("no avisa otro día", async () => {
    await runDailyTask("2026-04-02T16:00:00Z");

    expect(push.urls()).toEqual([]);
  });

  test("con el mes ya cerrado no vuelve a avisar", async () => {
    vi.setSystemTime(new Date("2026-04-02T18:00:00Z"));
    await (await createMarchClosing(my, 100_000)).closeAll();

    await runDailyTask(APRIL_5_9AM);

    expect(push.urls()).toEqual([]);
  });

  test("sin cuentas de ese mes no hay qué cerrar", async () => {
    const beto = await signedInClient("beto");
    const his = await createPhone();
    await createNotifications(beto).prepareActive(his.device);

    await runDailyTask(APRIL_1_9AM);

    expect(await titles()).toEqual(["Toca cerrar el mes"]);
    expect(await titles(his)).toEqual([]);
  });
});

describe("la hora", () => {
  beforeEach(async () => {
    await templates.createMonthly("2026-03-28");
  });

  test("antes de las 9:00 del dispositivo no sale", async () => {
    await runDailyTask(MARCH_28_8AM);

    expect(push.urls()).toEqual([]);
  });

  test("cada dispositivo recibe el suyo a las 9:00 de su zona", async () => {
    const madrid = await createPhone("Europe/Madrid");
    await createNotifications(await ana.openSession()).prepareActive(madrid.device);

    await runDailyTask("2026-03-28T08:00:00Z");
    const early = push.urls();
    await runDailyTask(MARCH_28_9AM);

    expect(early).toEqual([madrid.device.endpoint]);
    expect(push.urls()).toEqual([madrid.device.endpoint, phone.device.endpoint]);
  });

  test("el día es el de su zona: lo que toca el 28 no sale si allá sigue siendo 27", async () => {
    const auckland = await createPhone("Pacific/Auckland");
    await createNotifications(await ana.openSession()).prepareActive(auckland.device);

    await runDailyTask("2026-03-27T20:00:00Z");

    expect(push.urls()).toEqual([auckland.device.endpoint]);
  });

  test("uno activado después de las 9:00 empieza mañana", async () => {
    vi.setSystemTime(new Date("2026-03-28T16:30:00Z"));
    const late = await createPhone();
    await createNotifications(await ana.openSession()).prepareActive(late.device);

    await runDailyTask(MARCH_28_10AM);
    const today = await titles(late);
    await runDailyTask(MARCH_29_9AM);

    expect(today).toEqual([]);
    expect(await titles(late)).toEqual(["Plantillas por registrar"]);
  });

  test("no se entrega pasada la medianoche del dispositivo", async () => {
    await runDailyTask(MARCH_28_10AM);

    expect(push.headersTo(phone)).toMatchObject([{ ttl: String(14 * 60 * 60) }]);
  });
});

describe("una sola vez al día", () => {
  beforeEach(async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await templates.createMonthly("2026-03-28");
  });

  test("las horas siguientes no lo repiten, y mañana sale otra vez", async () => {
    await runDailyTask(MARCH_28_9AM);
    await runDailyTask(MARCH_28_10AM);
    const today = await titles();

    await runDailyTask(MARCH_29_9AM);

    expect(today).toHaveLength(1);
    expect(await titles()).toHaveLength(2);
  });

  test("dos tareas a la vez mandan uno", async () => {
    await Promise.all([runDailyTask(MARCH_28_9AM), runDailyTask(MARCH_28_9AM)]);

    expect(await titles()).toHaveLength(1);
  });

  test("si el servicio falló, se reintenta a la hora siguiente", async () => {
    push.answer(phone, () => new Response(null, { status: 503 }));
    await runDailyTask(MARCH_28_9AM);
    push.answer(phone, () => new Response(null, { status: 201 }));

    await runDailyTask(MARCH_28_10AM);
    await runDailyTask("2026-03-28T18:00:00Z");

    expect(push.urls()).toHaveLength(2);
  });

  test("lo que no salió ayer no sale hoy", async () => {
    await createMarchCard(my).then((card) => card.prepareCaptured(30_000, { today: "2026-03-27" }));
    await notifications.prefer({ templates: false });
    push.answer(phone, () => new Response(null, { status: 503 }));
    await runDailyTask(MARCH_28_9AM);

    await runDailyTask(MARCH_29_9AM);

    expect(push.urls()).toHaveLength(1);
  });

  test("lo que falló ayer tampoco sale hoy por algo que aparece en la tarde", async () => {
    push.answer(phone, () => new Response(null, { status: 503 }));
    await runDailyTask(MARCH_28_9AM);
    const [template] = await templates.list();
    await templates.remove(template?.id ?? "");
    await runDailyTask(MARCH_29_9AM);
    await templates.createMonthly("2026-03-29");

    await runDailyTask("2026-03-29T17:00:00Z");

    expect(push.urls()).toHaveLength(1);
  });

  test("volver a entrar el mismo día no lo repite", async () => {
    await runDailyTask(MARCH_28_9AM);
    await ana.call("POST", "/auth/sign-out");
    await createNotifications(await ana.openSession()).prepareActive(phone.device);

    await runDailyTask(MARCH_28_10AM);

    expect(await titles()).toHaveLength(1);
  });
});

describe("lo que toca se decide a las 9:00", () => {
  test("una plantilla creada después no avisa ese día, y mañana sí", async () => {
    await runDailyTask(MARCH_28_9AM);
    await templates.createMonthly("2026-03-28");
    await runDailyTask(MARCH_28_10AM);
    const today = push.urls();

    await runDailyTask(MARCH_29_9AM);

    expect(today).toEqual([]);
    expect(await titles()).toEqual(["Plantillas por registrar"]);
  });

  test("encender el interruptor después no avisa de lo que ya estaba", async () => {
    await templates.createMonthly("2026-03-28");
    await notifications.prefer({ templates: false });
    await runDailyTask(MARCH_28_9AM);
    await notifications.prefer({ templates: true });

    await runDailyTask(MARCH_28_10AM);

    expect(push.urls()).toEqual([]);
  });

  test("un corte comparado después no avisa, aunque venza ese día", async () => {
    const card = await createMarchCard(my);
    await runDailyTask(MARCH_31_9AM);
    await card.prepareCaptured(30_000, { today: "2026-03-31" });

    await runDailyTask("2026-03-31T17:00:00Z");

    expect(push.urls()).toEqual([]);
  });

  test("un mes que se vuelve a abrir después no avisa", async () => {
    vi.setSystemTime(new Date("2026-04-02T18:00:00Z"));
    const closing = await createMarchClosing(my, 100_000);
    await closing.closeAll();
    await runDailyTask(APRIL_5_9AM);
    await closing.reopen();

    await runDailyTask("2026-04-05T17:00:00Z");

    expect(push.urls()).toEqual([]);
  });

  test("si a las 9:00 la tarea no corrió, se decide en la hora siguiente", async () => {
    await templates.createMonthly("2026-03-28");

    await runDailyTask(MARCH_28_10AM);

    expect(await titles()).toEqual(["Plantillas por registrar"]);
  });
});

describe("lo que falló a las 9:00", () => {
  /** Los tres avisos del 1 de abril fallan a las 9:00, y desde ahí el servicio vuelve a contestar bien. */
  const prepareFailed = async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const card = await prepareAprilFirst(my);
    push.answer(phone, () => new Response(null, { status: 503 }));
    await runDailyTask(APRIL_1_9AM);
    push.answer(phone, () => new Response(null, { status: 201 }));
    return card;
  };
  /** Los títulos de lo que se mandó después de los tres que fallaron. */
  const retried = async () => (await titles()).slice(3).toSorted();

  test("dos tareas a la vez lo reintentan una sola vez", async () => {
    await prepareFailed();

    await Promise.all([runDailyTask(APRIL_1_10AM), runDailyTask(APRIL_1_10AM)]);

    expect(await retried()).toEqual([
      "Pago de «Tarjeta»",
      "Plantillas por registrar",
      "Toca cerrar el mes",
    ]);
  });

  test("no se reintenta si se apagó su interruptor", async () => {
    await prepareFailed();
    await notifications.prefer({ templates: false });

    await runDailyTask(APRIL_1_10AM);

    expect(await retried()).toEqual(["Pago de «Tarjeta»", "Toca cerrar el mes"]);
  });

  test("no se reintenta la plantilla que ya se registró", async () => {
    await prepareFailed();
    const [template] = await templates.list();
    await templates.skip(template?.id ?? "", "2026-04-01");

    await runDailyTask(APRIL_1_10AM);

    expect(await retried()).toEqual(["Pago de «Tarjeta»", "Toca cerrar el mes"]);
  });

  test("no se reintenta la tarjeta que ya se pagó", async () => {
    const card = await prepareFailed();
    await card.pay("2026-04-01", 54_321);

    await runDailyTask(APRIL_1_10AM);

    expect(await retried()).toEqual(["Plantillas por registrar", "Toca cerrar el mes"]);
  });

  test("no se reintenta el cierre del mes que ya se cerró", async () => {
    await prepareFailed();
    await (await createMarchClosing(my, 100_000)).closeAll("2026-03", "2026-04-01");

    await runDailyTask(APRIL_1_10AM);

    expect(await retried()).toEqual(["Pago de «Tarjeta»", "Plantillas por registrar"]);
  });

  test("reintentarlo no arrastra lo que apareció después", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await templates.createMonthly("2026-03-31");
    const card = await createMarchCard(my);
    push.answer(phone, () => new Response(null, { status: 503 }));
    await runDailyTask(MARCH_31_9AM);
    push.answer(phone, () => new Response(null, { status: 201 }));
    await card.prepareCaptured(30_000, { today: "2026-03-31" });

    await runDailyTask("2026-03-31T17:00:00Z");

    expect((await titles()).slice(1)).toEqual(["Plantillas por registrar"]);
  });
});

describe("a quién le llega", () => {
  beforeEach(async () => {
    await templates.createMonthly("2026-03-28");
  });

  test("lo de una persona no le llega a otra", async () => {
    const his = await createPhone();
    await createNotifications(await signedInClient("beto")).prepareActive(his.device);

    await runDailyTask(MARCH_28_9AM);

    expect(await titles()).toEqual(["Plantillas por registrar"]);
    expect(await titles(his)).toEqual([]);
  });

  test("a quien cerró sesión no le llega nada", async () => {
    await ana.call("POST", "/auth/sign-out");

    await runDailyTask(MARCH_28_9AM);

    expect(push.urls()).toEqual([]);
  });

  test("con la sesión vencida no llega nada, aunque el dispositivo no se haya abierto", async () => {
    await env.DB.prepare("UPDATE session SET expires_at = ?")
      .bind(Date.parse(MARCH_28_9AM) - 1000)
      .run();

    await runDailyTask(MARCH_28_9AM);

    expect(push.urls()).toEqual([]);
  });

  test("cambiar la contraseña apaga los avisos en todos los dispositivos", async () => {
    const lost = await createPhone();
    await createNotifications(await ana.openSession()).prepareActive(lost.device);
    const change = {
      currentPassword: "una-clave-de-prueba",
      newPassword: "otra-clave-de-prueba",
    };

    const { status } = await ana.call("POST", "/auth/change-password", change);
    await runDailyTask(MARCH_28_9AM);

    expect(status).toBe(204);
    expect(push.urls()).toEqual([]);
  });

  test("uno que ya no existe se quita y los demás reciben el suyo", async () => {
    const other = await createPhone();
    await createNotifications(await ana.openSession()).prepareActive(other.device);
    push.answer(phone, () => new Response(null, { status: 410 }));

    await runDailyTask(MARCH_28_9AM);

    expect(await titles(other)).toEqual(["Plantillas por registrar"]);
    expect((await notifications.get()).deviceActive).toBe(false);
  });
});

test.each([
  ["templates", ["Pago de «Tarjeta»", "Toca cerrar el mes"]],
  ["cardPayments", ["Plantillas por registrar", "Toca cerrar el mes"]],
  ["monthClosing", ["Pago de «Tarjeta»", "Plantillas por registrar"]],
] as const)("con «%s» apagado solo llegan los demás", async (kind, expected) => {
  await prepareAprilFirst(my);
  await notifications.prefer({ [kind]: false });

  await runDailyTask(APRIL_1_9AM);

  expect((await titles()).toSorted()).toEqual(expected);
});

test("ningún aviso lleva montos ni notas", async () => {
  await prepareAprilFirst(my);
  await templates.create({ ...templates.monthly("2026-04-01"), cents: 98_765, note: "Secreta" });

  await runDailyTask(APRIL_1_9AM);
  const texts = (await push.inbox(phone)).map(({ title, body }) => `${title} ${body}`);

  expect(texts).toHaveLength(3);
  expect(texts.join("\n")).not.toMatch(/\$|543|987|\d[.,]\d|Secreta/);
});

test("sin las llaves del ambiente la tarea termina sin mandar nada", async () => {
  await templates.createMonthly("2026-03-28");

  await runDailyTask(MARCH_28_9AM, { bindings: { VAPID_SUBJECT: "" } });

  expect(push.urls()).toEqual([]);
});
