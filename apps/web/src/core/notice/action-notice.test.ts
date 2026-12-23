import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { ApiError } from "../http/client.ts";
import { type ActionTask, createActionNotice, HOLD_MS } from "./action-notice.ts";

type Reply = { resolve: () => void; reject: (error: unknown) => void };

let notice: ReturnType<typeof createActionNotice>;
/** Las peticiones hechas, en orden, para responderlas cuando la prueba quiera. */
let sent: (Reply & { request: string })[];

const send = (request: string) => () =>
  new Promise<void>((resolve, reject) => sent.push({ request, resolve, reject }));
const task = (key: string, change: Partial<ActionTask> = {}): ActionTask => ({
  key,
  running: "Guardando…",
  done: `${key} guardado`,
  failed: "No se guardó.",
  run: send(`registrar ${key}`),
  undo: send(`deshacer ${key}`),
  ...change,
});
const requests = () => sent.map(({ request }) => request);
const phase = () => notice.getState().current?.phase;
const message = () => notice.getState().current?.message;

/** Responde lo último que se pidió o, con `request`, eso. */
async function answer(change: (reply: Reply) => void = (reply) => reply.resolve(), request = "") {
  const last = sent.findLast((one) => one.request.includes(request));
  if (last) change(last);
  await vi.advanceTimersByTimeAsync(0);
}
const offline = (reply: Reply) => reply.reject(new TypeError("Failed to fetch"));
const rejected = (reply: Reply) =>
  reply.reject(new ApiError(422, { error: { code: "x", message: "La cuenta está archivada." } }));

beforeEach(() => {
  vi.useFakeTimers();
  sent = [];
  notice = createActionNotice();
});
afterEach(() => void vi.useRealTimers());

test("no dice que está hecho hasta que se confirma, y no se va solo", async () => {
  notice.start(task("Café"));
  expect(phase()).toBe("running");
  await answer();
  expect(phase()).toBe("done");
  await vi.advanceTimersByTimeAsync(60_000);
  expect(phase()).toBe("done");
});

test("dos toques seguidos son uno, aunque la respuesta llegue entre los dos", async () => {
  notice.start(task("Café"));
  notice.start(task("Café"));
  await answer();
  notice.start(task("Café"));
  expect(requests()).toEqual(["registrar Café"]);

  await vi.advanceTimersByTimeAsync(HOLD_MS);
  notice.start(task("Café"));
  expect(requests()).toHaveLength(2);
});

const ok = (reply: Reply) => reply.resolve();

test("dos distintas a la vez se hacen las dos, y se cuenta la última que se tocó", async () => {
  notice.start(task("Celular"));
  notice.start(task("Café"));
  notice.start(task("Celular"));
  expect(requests()).toEqual(["registrar Celular", "registrar Café"]);
  await answer(ok, "Café");
  expect(message()).toBe("Café guardado");
  await answer(ok, "Celular");
  expect(message()).toBe("Café guardado");
  notice.undo();
  expect(requests().at(-1)).toBe("deshacer Café");
});

test.each([
  ["antes", ["Celular", "Café"]],
  ["después", ["Café", "Celular"]],
])("si una falla %s de que la otra se guarde, el fallo es lo que se ve", async (_when, order) => {
  const failing = { failed: "No se guardó Celular." };
  notice.start(task("Celular", failing));
  notice.start(task("Café"));
  for (const key of order) await answer(key === "Celular" ? offline : ok, key);
  expect(message()).toContain("No se guardó Celular.");

  notice.retry();
  await answer();
  expect(message()).toBe("Celular guardado");
});

test("si las dos fallan se ven una tras otra", async () => {
  notice.start(task("Celular", { failed: "No se guardó Celular." }));
  notice.start(task("Café", { failed: "No se guardó Café." }));
  await answer(offline, "Celular");
  await answer(offline, "Café");
  expect(message()).toContain("Café");
  notice.retry();
  await answer();
  expect(message()).toContain("No se guardó Celular.");
  notice.retry();
  expect(requests().at(-1)).toBe("registrar Celular");
});

test("un fallo que no se alcanzó a ver se dice en la pantalla siguiente", async () => {
  notice.enter("/registrar");
  notice.start(task("Celular", { failed: "No se guardó Celular." }));
  notice.start(task("Café"));
  await answer(offline, "Celular");
  notice.enter("/movimientos");
  await answer(ok, "Café");
  expect(message()).toContain("No se guardó Celular.");
  notice.enter("/cuentas");
  expect(phase()).toBeUndefined();
});

test("cerrar un fallo no deja que el segundo toque deshaga lo que había detrás", async () => {
  notice.start(task("Celular"));
  notice.start(task("Café"));
  await answer(ok, "Café");
  await answer(rejected, "Celular");
  notice.dismiss();
  expect(message()).toBe("Café guardado");
  notice.undo();
  expect(requests()).toHaveLength(2);
  await vi.advanceTimersByTimeAsync(HOLD_MS);
  notice.undo();
  expect(requests().at(-1)).toBe("deshacer Café");
});

test("sin red dice que no se guardó, y reintentar repite lo mismo", async () => {
  const run = vi.fn(send("registrar Café"));
  notice.start(task("Café", { run }));
  await answer(offline);
  expect(notice.getState().current).toMatchObject({ phase: "failed", canRetry: true });
  expect(notice.getState().current?.message).toContain("No se guardó.");
  notice.retry();
  await answer();
  expect(run).toHaveBeenCalledTimes(2);
  expect(phase()).toBe("done");
});

test("el segundo toque en Reintentar no deshace lo que se acaba de guardar", async () => {
  notice.start(task("Café"));
  await answer(offline);
  notice.retry();
  await answer();
  notice.undo();
  expect(requests()).toEqual(["registrar Café", "registrar Café"]);
  await vi.advanceTimersByTimeAsync(HOLD_MS);
  notice.undo();
  expect(requests().at(-1)).toBe("deshacer Café");
});

test("si la API lo rechaza se ve su mensaje y no se ofrece repetirlo", async () => {
  notice.start(task("Café"));
  await answer(rejected);
  expect(notice.getState().current).toMatchObject({
    phase: "failed",
    message: "La cuenta está archivada.",
    canRetry: false,
  });
  notice.dismiss();
  expect(phase()).toBeUndefined();
});

test("al deshacer se va el aviso; si no se pudo, se puede reintentar deshacer", async () => {
  notice.start(task("Café"));
  await answer();
  notice.undo();
  expect(phase()).toBe("undoing");
  await answer(offline);
  expect(notice.getState().current?.message).toContain("No se deshizo.");
  notice.retry();
  expect(requests().at(-1)).toBe("deshacer Café");
  await answer();
  expect(phase()).toBeUndefined();
});

test("salir de la pantalla lo quita, pero uno a medias se queda por si falla", async () => {
  notice.enter("/registrar");
  notice.start(task("Café"));
  await answer();
  notice.enter("/movimientos");
  expect(phase()).toBeUndefined();

  notice.start(task("Tacos"));
  notice.enter("/cuentas");
  await answer(offline);
  expect(phase()).toBe("failed");
  notice.retry();
  await answer();
  expect(phase()).toBeUndefined();
});

test("si falla en una pantalla que no enseña avisos, se dice en la siguiente que sí", async () => {
  notice.enter("/registrar");
  notice.start(task("Café"));
  notice.enter();
  await answer(offline);
  notice.enter("/movimientos");
  expect(phase()).toBe("failed");
});

test("uno para la pantalla siguiente se ve al llegar a ella", async () => {
  notice.enter();
  notice.start(task("Café", { showOnNext: true }));
  notice.enter("/movimientos");
  await answer();
  expect(phase()).toBe("done");
  notice.enter("/registrar");
  expect(phase()).toBeUndefined();
});

test("avisa cuándo ya se puede reordenar lo que se toca", async () => {
  notice.start(task("Café"));
  expect(notice.getState().isHolding).toBe(true);
  await answer();
  expect(notice.getState().isHolding).toBe(true);
  await vi.advanceTimersByTimeAsync(HOLD_MS);
  expect(notice.getState().isHolding).toBe(false);
});
