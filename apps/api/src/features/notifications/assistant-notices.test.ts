import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { signedInClient, type TestClient } from "../../test/client.ts";
import { type Recorder, recorderOf } from "../mcp/test/recorder.ts";
import { createLedger } from "../movements/test/ledger.ts";
import { createNotifications } from "./test/notifications.ts";
import { createPhone, type Phone } from "./test/phone.ts";
import { type PushService, stubPushService } from "./test/push-service.ts";

let push: PushService;
let ana: TestClient;
let phone: Phone;
let claude: Recorder;
beforeEach(async () => {
  push = stubPushService();
  ana = await signedInClient("ana");
  claude = await recorderOf(await createLedger(ana), { name: "Claude" });
  phone = await createPhone();
  await createNotifications(ana).prepareActive(phone.device);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const bodies = async () => (await push.inbox(phone)).map(({ body }) => body);

test("registrar avisa quién fue, sin decir qué ni cuánto", async () => {
  await claude.recorded({ amount: "123.45", name: "Tacos", note: "Secreta" });

  expect(await push.inbox(phone)).toEqual([
    {
      title: "Claude",
      body: "Registró algo en tus movimientos.",
      navigate: "https://app.example.com/movimientos",
      tag: `assistant-${claude.id}`,
      lang: "es",
      app_badge: 0,
    },
  ]);
});

test("corregir y deshacer también avisan", async () => {
  const { movement } = await claude.recorded();
  const { body } = await claude.correct(movement.id, { name: "Cena" });

  await claude.undo(body.change_id);

  expect(await bodies()).toEqual([
    "Registró algo en tus movimientos.",
    "Corrigió algo en tus movimientos.",
    "Deshizo algo en tus movimientos.",
  ]);
});

test("repetir lo que ya estaba hecho no vuelve a avisar", async () => {
  const { change_id } = await claude.recorded({ idempotency_key: "clave-repetida-1" });
  await claude.record({ idempotency_key: "clave-repetida-1" });
  await claude.undo(change_id);

  await claude.undo(change_id);

  expect(await bodies()).toEqual([
    "Registró algo en tus movimientos.",
    "Deshizo algo en tus movimientos.",
  ]);
});

test("lo que no se guardó no avisa", async () => {
  const { isError } = await claude.record({ amount: "-1" });

  expect(isError).toBe(true);
  expect(push.urls()).toEqual([]);
});

test("varios seguidos comparten tema: el último sustituye a los que no se han entregado", async () => {
  await claude.recorded();
  await claude.recorded();

  const [first, second] = push.headersTo(phone);

  expect(first?.topic).toMatch(/^[\w-]{32}$/);
  expect(second?.topic).toBe(first?.topic);
});

test("si el servicio push falla, el asistente recibe la misma respuesta", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  push.answer(phone, () => Promise.reject(new Error("sin red")));

  const { isError, body } = await claude.record();

  expect(isError).toBe(false);
  expect(body).toMatchObject({ already_recorded: false, movement: { name: "Tacos" } });
  expect(push.urls()).toHaveLength(1);
});

test("con el interruptor apagado no llega", async () => {
  await createNotifications(ana).prefer({ assistants: false });

  await claude.recorded();

  expect(push.urls()).toEqual([]);
});

test("llega a todos los dispositivos de la persona, y a nadie más", async () => {
  const tablet = await createPhone();
  await createNotifications(await ana.openSession()).prepareActive(tablet.device);
  const his = await createPhone();
  await createNotifications(await signedInClient("beto")).prepareActive(his.device);

  await claude.recorded();

  expect(push.urls().toSorted()).toEqual(
    [phone.device.endpoint, tablet.device.endpoint].toSorted(),
  );
});

test("a un dispositivo con la sesión vencida no le llega", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 365 * 24 * 60 * 60 * 1000 });

  await claude.recorded();

  expect(push.urls()).toEqual([]);
});
