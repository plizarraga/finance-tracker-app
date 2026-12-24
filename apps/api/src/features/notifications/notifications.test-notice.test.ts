import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { signedInClient, type TestClient } from "../../test/client.ts";
import { failsWith } from "../../test/fails-with.ts";
import { createNotifications } from "./test/notifications.ts";
import { createPhone, type Phone } from "./test/phone.ts";
import { type PushService, stubPushService } from "./test/push-service.ts";

let push: PushService;
let ana: TestClient;
let phone: Phone;
let notifications: ReturnType<typeof createNotifications>;
beforeEach(async () => {
  push = stubPushService();
  ana = await signedInClient("ana");
  phone = await createPhone();
  notifications = createNotifications(ana);
  await notifications.prepareActive(phone.device);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test("llega cifrado solo a este dispositivo", async () => {
  const other = createNotifications(await ana.openSession());
  await other.prepareActive((await createPhone()).device);

  const res = await notifications.sendTest();

  expect(res).toEqual({ status: 204, body: null });
  expect(push.urls()).toEqual([phone.device.endpoint]);
  expect(await push.inbox(phone)).toMatchObject([{ title: "Avisos activados" }]);
});

test("es declarativo y lleva la dirección completa, para que el navegador lo abra sin el service worker", async () => {
  await notifications.sendTest();

  expect(await push.messages(phone)).toEqual([
    {
      web_push: 8030,
      app_badge: 0,
      notification: {
        title: "Avisos activados",
        body: "Así te van a llegar en este dispositivo.",
        navigate: "https://app.example.com/cuentas/ajustes",
        tag: "test",
        lang: "es",
        app_badge: 0,
      },
    },
  ]);
});

test("lleva las cabeceras que piden los servicios push", async () => {
  await notifications.sendTest();

  const [headers] = push.headersTo(phone);

  expect(headers).toMatchObject({
    authorization: expect.stringMatching(
      new RegExp(`^vapid t=[\\w-]+\\.[\\w-]+\\.[\\w-]+, k=${env.VAPID_PUBLIC_KEY}$`),
    ),
    "content-encoding": "aes128gcm",
    "content-type": "application/octet-stream",
    topic: expect.stringMatching(/^[\w-]{32}$/),
    ttl: "60",
    urgency: "high",
  });
});

test("sin dispositivo activo dice que primero hay que activarlo", async () => {
  await notifications.deactivate();

  const res = await notifications.sendTest();

  expect(res).toMatchObject(failsWith(409, "device_not_active"));
});

test.each([404, 410])("un %s del servicio quita el dispositivo", async (status) => {
  push.answer(phone, () => new Response(null, { status }));

  const res = await notifications.sendTest();

  expect(res).toMatchObject(failsWith(409, "device_expired"));
  expect((await notifications.get()).deviceActive).toBe(false);
});

describe("un fallo del servicio", () => {
  let logged: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    logged = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  test.each([
    ["429", () => new Response(null, { status: 429 })],
    ["503", () => new Response(null, { status: 503 })],
    ["sin conexión", () => Promise.reject(new Error(`Falló ${phone.device.endpoint}`))],
  ])("conserva el dispositivo: %s", async (_case, answer) => {
    push.answer(phone, answer);

    const res = await notifications.sendTest();

    expect(res).toMatchObject(failsWith(502, "push_failed"));
    expect((await notifications.get()).deviceActive).toBe(true);
  });

  test("no deja en el registro la dirección, las llaves ni el texto", async () => {
    push.answer(phone, () => Promise.reject(new Error(`Falló ${phone.device.endpoint}`)));

    await notifications.sendTest();

    expect(logged.mock.calls).toEqual([["No se envió un aviso", { reason: "Error" }]]);
  });

  test("una redirección no se sigue", async () => {
    const headers = { location: "https://ejemplo.com/robar" };
    push.answer(phone, () => new Response(null, { status: 307, headers }));

    const res = await notifications.sendTest();

    expect(res).toMatchObject(failsWith(502, "push_failed"));
    expect(push.urls()).toEqual([phone.device.endpoint]);
  });
});
