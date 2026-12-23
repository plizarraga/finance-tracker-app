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
/** Lo que dice el aviso a la vista. `undefined` si no hay. */
const phase = () => notice.getState().current?.phase;
const message = () => notice.getState().current?.message;
const holdOff = () => vi.advanceTimersByTimeAsync(HOLD_MS);

const ok = (reply: Reply) => reply.resolve();
/** Responde lo último que se pidió o, con `request`, eso. */
async function answer(change: (reply: Reply) => void = ok, request = "") {
  const last = sent.findLast((one) => one.request.includes(request));
  if (!last) throw new Error(`Nadie pidió ${request}`);
  change(last);
  await vi.advanceTimersByTimeAsync(0);
}
const offline = (reply: Reply) => reply.reject(new TypeError("Failed to fetch"));
const rejected = (reply: Reply) =>
  reply.reject(new ApiError(422, { error: { code: "x", message: "La cuenta está archivada." } }));

const CELULAR = task("Celular", { failed: "No se guardó Celular." });
const CAFE = task("Café", { failed: "No se guardó Café." });
/** Lo registra y espera a que se confirme. */
async function finish(done: ActionTask) {
  notice.start(done);
  await answer();
}

beforeEach(() => {
  vi.useFakeTimers();
  sent = [];
  notice = createActionNotice();
});
afterEach(() => void vi.useRealTimers());

test("no dice que está hecho hasta que se confirma", async () => {
  notice.start(CAFE);
  const before = phase();

  await answer();

  expect(before).toBe("running");
  expect(phase()).toBe("done");
});

test("el aviso de lo hecho no se va solo", async () => {
  await finish(CAFE);

  await vi.advanceTimersByTimeAsync(60_000);

  expect(phase()).toBe("done");
});

test("dos toques seguidos son uno", () => {
  notice.start(CAFE);

  notice.start(CAFE);

  expect(requests()).toEqual(["registrar Café"]);
});

test("dos toques seguidos son uno aunque la respuesta llegue entre los dos", async () => {
  await finish(CAFE);

  notice.start(CAFE);

  expect(requests()).toEqual(["registrar Café"]);
});

test("pasado un momento, tocar lo mismo lo registra otra vez", async () => {
  await finish(CAFE);
  await holdOff();

  notice.start(CAFE);

  expect(requests()).toEqual(["registrar Café", "registrar Café"]);
});

test("dos distintas a la vez se hacen las dos, y repetir una mientras tanto no la duplica", () => {
  notice.start(CELULAR);
  notice.start(CAFE);
  notice.start(CELULAR);

  expect(requests()).toEqual(["registrar Celular", "registrar Café"]);
});

test("de dos a la vez se cuenta la última que se tocó, no la última que terminó", async () => {
  notice.start(CELULAR);
  notice.start(CAFE);
  notice.start(CELULAR);

  await answer(ok, "Café");
  const first = message();
  await answer(ok, "Celular");

  expect([first, message()]).toEqual(["Café guardado", "Café guardado"]);
});

test("de dos a la vez, «Deshacer» deshace la que se cuenta", async () => {
  notice.start(CELULAR);
  notice.start(CAFE);
  notice.start(CELULAR);
  await answer(ok, "Café");
  await answer(ok, "Celular");

  notice.undo();

  expect(requests().at(-1)).toBe("deshacer Café");
});

/** Las dos a la vez; falla Celular, antes o después de que Café se guarde. */
async function failFirst() {
  notice.start(CELULAR);
  notice.start(CAFE);
  await answer(offline, "Celular");
  await answer(ok, "Café");
}
async function failLast() {
  notice.start(CELULAR);
  notice.start(CAFE);
  await answer(ok, "Café");
  await answer(offline, "Celular");
}
const ORDERS = [
  ["antes", failFirst],
  ["después", failLast],
] as const;

test.each(ORDERS)(
  "si una falla %s de que la otra se guarde, el fallo es lo que se ve",
  async (_when, failOne) => {
    await failOne();

    const shown = message();

    expect(shown).toContain("No se guardó Celular.");
  },
);

test.each(ORDERS)(
  "la que falló %s de que la otra se guardara se puede reintentar",
  async (_when, failOne) => {
    await failOne();

    notice.retry();
    await answer();

    expect(message()).toBe("Celular guardado");
  },
);

test("si las dos fallan se ven una tras otra", async () => {
  notice.start(CELULAR);
  notice.start(CAFE);
  await answer(offline, "Celular");
  await answer(offline, "Café");
  const first = message();

  notice.retry();
  await answer();

  expect(first).toContain("No se guardó Café.");
  expect(message()).toContain("No se guardó Celular.");
});

test("si las dos fallan, la segunda también se puede reintentar", async () => {
  notice.start(CELULAR);
  notice.start(CAFE);
  await answer(offline, "Celular");
  await answer(offline, "Café");
  notice.retry();
  await answer();

  notice.retry();

  expect(requests().slice(2)).toEqual(["registrar Café", "registrar Celular"]);
});

test("un fallo que no se alcanzó a ver se dice en la pantalla siguiente", async () => {
  notice.enter("/registrar");
  notice.start(CELULAR);
  notice.start(CAFE);
  await answer(offline, "Celular");

  notice.enter("/movimientos");
  await answer(ok, "Café");

  expect(message()).toContain("No se guardó Celular.");
});

test("un fallo que ya se vio en la pantalla siguiente se va con ella", async () => {
  notice.enter("/registrar");
  notice.start(CELULAR);
  notice.start(CAFE);
  await answer(offline, "Celular");
  notice.enter("/movimientos");
  await answer(ok, "Café");

  notice.enter("/cuentas");

  expect(phase()).toBeUndefined();
});

/** Café quedó guardado y encima se ve que Celular no se aceptó. */
async function rejectOverDone() {
  notice.start(CELULAR);
  notice.start(CAFE);
  await answer(ok, "Café");
  await answer(rejected, "Celular");
}

test("al cerrar un fallo se ve lo que había detrás, y el segundo toque no lo deshace", async () => {
  await rejectOverDone();

  notice.dismiss();
  notice.undo();

  expect(message()).toBe("Café guardado");
  expect(requests()).toEqual(["registrar Celular", "registrar Café"]);
});

test("lo que había detrás de un fallo se puede deshacer pasado un momento", async () => {
  await rejectOverDone();
  notice.dismiss();
  await holdOff();

  notice.undo();

  expect(requests().at(-1)).toBe("deshacer Café");
});

test("sin red dice que no se guardó y ofrece reintentar", async () => {
  notice.start(CAFE);

  await answer(offline);

  expect(notice.getState().current).toMatchObject({
    phase: "failed",
    message: expect.stringContaining("No se guardó Café."),
    canRetry: true,
  });
});

test("reintentar repite lo mismo", async () => {
  const run = vi.fn(send("registrar Café"));
  notice.start({ ...CAFE, run });
  await answer(offline);

  notice.retry();
  await answer();

  expect(run).toHaveBeenCalledTimes(2);
  expect(phase()).toBe("done");
});

test("el segundo toque en Reintentar no deshace lo que se acaba de guardar", async () => {
  notice.start(CAFE);
  await answer(offline);
  notice.retry();
  await answer();

  notice.undo();

  expect(requests()).toEqual(["registrar Café", "registrar Café"]);
});

test("lo que se guardó al reintentar se puede deshacer pasado un momento", async () => {
  notice.start(CAFE);
  await answer(offline);
  notice.retry();
  await answer();
  await holdOff();

  notice.undo();

  expect(requests().at(-1)).toBe("deshacer Café");
});

test("si la API lo rechaza se ve su mensaje y no se ofrece repetirlo", async () => {
  notice.start(CAFE);

  await answer(rejected);

  expect(notice.getState().current).toMatchObject({
    phase: "failed",
    message: "La cuenta está archivada.",
    canRetry: false,
  });
});

test("«Cerrar» quita el aviso de lo que la API rechazó", async () => {
  notice.start(CAFE);
  await answer(rejected);

  notice.dismiss();

  expect(phase()).toBeUndefined();
});

test("al deshacer lo dice, y al confirmarse se va el aviso", async () => {
  await finish(CAFE);

  notice.undo();
  const meanwhile = phase();
  await answer();

  expect(meanwhile).toBe("undoing");
  expect(phase()).toBeUndefined();
});

test("si no se pudo deshacer, lo dice", async () => {
  await finish(CAFE);
  notice.undo();

  await answer(offline);

  expect(message()).toContain("No se deshizo.");
});

test("lo que no se pudo deshacer se puede reintentar", async () => {
  await finish(CAFE);
  notice.undo();
  await answer(offline);

  notice.retry();
  await answer();

  expect(requests()).toEqual(["registrar Café", "deshacer Café", "deshacer Café"]);
  expect(phase()).toBeUndefined();
});

test("salir de la pantalla quita el aviso de lo hecho", async () => {
  notice.enter("/registrar");
  await finish(CAFE);

  notice.enter("/movimientos");

  expect(phase()).toBeUndefined();
});

test("salir de la pantalla no quita uno a medias, por si falla", async () => {
  notice.enter("/movimientos");
  notice.start(CAFE);

  notice.enter("/cuentas");
  await answer(offline);

  expect(phase()).toBe("failed");
});

test("uno de la pantalla anterior que se guarda al reintentar ya no se cuenta", async () => {
  notice.enter("/movimientos");
  notice.start(CAFE);
  notice.enter("/cuentas");
  await answer(offline);

  notice.retry();
  await answer();

  expect(phase()).toBeUndefined();
});

test("si falla en una pantalla que no enseña avisos, se dice en la siguiente que sí", async () => {
  notice.enter("/registrar");
  notice.start(CAFE);
  notice.enter();
  await answer(offline);

  notice.enter("/movimientos");

  expect(phase()).toBe("failed");
});

test("uno para la pantalla siguiente se ve al llegar a ella", async () => {
  notice.enter();
  notice.start({ ...CAFE, showOnNext: true });

  notice.enter("/movimientos");
  await answer();

  expect(phase()).toBe("done");
});

test("uno para la pantalla siguiente se va al salir de ella", async () => {
  notice.enter();
  notice.start({ ...CAFE, showOnNext: true });
  notice.enter("/movimientos");
  await answer();

  notice.enter("/registrar");

  expect(phase()).toBeUndefined();
});

test("no deja reordenar lo que se toca hasta un momento después de confirmarse", async () => {
  notice.start(CAFE);
  const holding = [notice.getState().isHolding];
  await answer();
  holding.push(notice.getState().isHolding);

  await holdOff();
  holding.push(notice.getState().isHolding);

  expect(holding).toEqual([true, true, false]);
});
