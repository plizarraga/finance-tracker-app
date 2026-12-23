import { env } from "cloudflare:workers";
import { MAX_PUSH_DEVICES, type PushDevice } from "contract";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { signedInClient, type TestClient } from "../../test/client.ts";
import { failsWith } from "../../test/fails-with.ts";
import { ALL_ON, createNotifications } from "./test/notifications.ts";
import { createPhone, type Phone } from "./test/phone.ts";
import { type PushService, stubPushService } from "./test/push-service.ts";

let push: PushService;
let ana: TestClient;
let phone: Phone;
beforeEach(async () => {
  push = stubPushService();
  ana = await signedInClient("ana");
  phone = await createPhone();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

test("al empezar no hay dispositivo, todos los avisos están encendidos y se da la llave pública", async () => {
  const settings = await createNotifications(ana).get();

  expect(settings).toEqual({
    publicKey: env.VAPID_PUBLIC_KEY,
    deviceActive: false,
    preferences: ALL_ON,
  });
});

describe("activar", () => {
  test("deja activo este dispositivo, y repetirlo da lo mismo", async () => {
    const notifications = createNotifications(ana);

    const first = await notifications.activate(phone.device);
    const repeated = await notifications.activate(phone.device);

    expect(first).toMatchObject({ status: 200, body: { deviceActive: true } });
    expect(repeated).toEqual(first);
  });

  test("solo vale para la sesión que lo activó", async () => {
    const other = createNotifications(await ana.openSession());
    await createNotifications(ana).prepareActive(phone.device);

    const settings = await other.get();

    expect(settings.deviceActive).toBe(false);
  });

  test("renovarlo sustituye la dirección anterior", async () => {
    const notifications = createNotifications(ana);
    const renewed = await createPhone();
    await notifications.prepareActive(phone.device);
    await notifications.prepareActive(renewed.device);

    await notifications.sendTest();

    expect(push.urls()).toEqual([renewed.device.endpoint]);
  });

  test("el mismo navegador con otra persona deja de ser de la primera", async () => {
    const hers = createNotifications(ana);
    const his = createNotifications(await signedInClient("beto"));
    await hers.prepareActive(phone.device);

    await his.prepareActive(phone.device);

    expect((await hers.get()).deviceActive).toBe(false);
    expect((await his.get()).deviceActive).toBe(true);
  });

  /** Llena el tope de Ana en otras sesiones y devuelve una de ellas, con su dispositivo. */
  const prepareFull = async () => {
    const prepareOne = async () => {
      const session = await ana.openSession();
      const { device } = await createPhone();
      await createNotifications(session).prepareActive(device);
      return { session, device };
    };
    const [first] = await Promise.all(Array.from({ length: MAX_PUSH_DEVICES }, prepareOne));
    if (!first) throw new Error("El tope de prueba está en cero");
    return first;
  };

  test("tiene un tope por persona, y renovar uno que ya estaba sí se puede", async () => {
    const { session } = await prepareFull();

    const extra = await createNotifications(ana).activate(phone.device);
    const renewed = await createNotifications(session).activate(phone.device);

    expect(extra).toMatchObject(failsWith(422, "too_many_devices"));
    expect(renewed.status).toBe(200);
  });

  test("si se rechaza por el tope, la otra persona de ese navegador conserva el suyo", async () => {
    const his = createNotifications(await signedInClient("beto"));
    await his.prepareActive(phone.device);
    await prepareFull();

    const rejected = await createNotifications(ana).activate(phone.device);

    expect(rejected).toMatchObject(failsWith(422, "too_many_devices"));
    expect((await his.get()).deviceActive).toBe(true);
  });

  test("con el tope lleno, volver a entrar en el mismo navegador sí se puede", async () => {
    const { session, device } = await prepareFull();

    const again = await createNotifications(ana).activate(device);

    expect(again.status).toBe(200);
    expect((await createNotifications(session).get()).deviceActive).toBe(false);
  });
});

describe("la dirección del servicio push", () => {
  test.each([
    ["Google", "https://fcm.googleapis.com/fcm/send/abc"],
    ["Apple", "https://web.push.apple.com/abc"],
    ["Mozilla", "https://updates.push.services.mozilla.com/wpush/v2/abc"],
    ["Windows", "https://wns2-by3p.notify.windows.com/w/?token=abc"],
  ])("se acepta si es de %s", async (_service, endpoint) => {
    const res = await createNotifications(ana).activate({ ...phone.device, endpoint });

    expect(res.status).toBe(200);
  });

  test.each([
    "https://fcm.googleapis.com.ejemplo.com/fcm/send/abc",
    "https://ejemplofcm.googleapis.com/abc",
    "https://ejemplonotify.windows.com/w/",
    "https://ejemplo.com/fcm.googleapis.com",
    "https://fcm.googleapis.com@ejemplo.com/abc",
    "https://ana:clave@fcm.googleapis.com/abc",
    "https://fcm.googleapis.com:8443/abc",
    "https://127.0.0.1/abc",
  ])("se rechaza %s y no se guarda", async (endpoint) => {
    const notifications = createNotifications(ana);

    const res = await notifications.activate({ ...phone.device, endpoint });

    expect(res).toMatchObject(failsWith(422, "push_service_not_supported"));
    expect((await notifications.get()).deviceActive).toBe(false);
  });

  test.each([
    ["una dirección sin https", { endpoint: "http://fcm.googleapis.com/fcm/send/abc" }],
    ["una dirección que no lo es", { endpoint: "fcm.googleapis.com" }],
    ["una zona que no existe", { timeZone: "America/Aztlan" }],
    ["un desfase en vez de una zona", { timeZone: "+05:00" }],
    ["una llave de otro tamaño", { keys: { p256dh: "BCVx", auth: "BTBZMqHH6r4Tts7J_aSIgg" } }],
  ] satisfies [string, Partial<PushDevice>][])("no es válida %s", async (_case, change) => {
    const res = await createNotifications(ana).activate({ ...phone.device, ...change });

    expect(res).toMatchObject(failsWith(400, "invalid_request"));
  });
});

test("apagar el dispositivo no toca el de otra persona, y repetirlo da lo mismo", async () => {
  const hers = createNotifications(ana);
  const his = createNotifications(await signedInClient("beto"));
  await hers.prepareActive(phone.device);
  await his.prepareActive((await createPhone()).device);

  const off = await hers.deactivate();
  const repeated = await hers.deactivate();

  expect(off).toMatchObject({ status: 200, body: { deviceActive: false } });
  expect(repeated).toEqual(off);
  expect((await his.get()).deviceActive).toBe(true);
});

test("sin las llaves del ambiente se dice que no hay avisos y no se puede activar", async () => {
  const unconfigured = await signedInClient("beto", env.DB, { VAPID_PRIVATE_KEY: "" });
  const notifications = createNotifications(unconfigured);

  const settings = await notifications.get();
  const activated = await notifications.activate(phone.device);
  const tested = await notifications.sendTest();

  expect(settings).toMatchObject({ publicKey: null, deviceActive: false });
  expect(activated).toMatchObject(failsWith(503, "notifications_unavailable"));
  expect(tested).toMatchObject(failsWith(503, "notifications_unavailable"));
});
