import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { ApiError } from "../http/client.ts";
import { type ActionTask, createActionNotice, DONE_MS, HOLD_MS } from "./action-notice.ts";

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

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
/** Lo que se ve justo antes de que venza y al vencer. */
async function aroundDeadline() {
  await pass(DONE_MS - 1);
  const before = message();
  await pass(1);
  return [before, message()];
}

describe("el aviso de lo hecho se va solo", () => {
  beforeEach(() => notice.enter("/registrar"));

  test("a los 8 segundos", async () => {
    await finish(CAFE);

    await pass(7_999);
    const before = message();
    await pass(1);

    expect([before, message()]).toEqual(["Café guardado", undefined]);
  });

  test("aunque no se pueda deshacer", async () => {
    await finish({ ...CAFE, unchanged: () => "Café ya está al día" });

    const shown = await aroundDeadline();

    expect(shown).toEqual(["Café ya está al día", undefined]);
  });

  test("al irse deja su espacio hasta salir de la pantalla, para no mover la lista", async () => {
    await finish(CAFE);
    const keepsSpace = [notice.getState().keepsSpace];

    await pass(DONE_MS);
    keepsSpace.push(notice.getState().keepsSpace);
    notice.enter("/movimientos");
    keepsSpace.push(notice.getState().keepsSpace);

    expect(keepsSpace).toEqual([false, true, false]);
  });

  test.each([
    ["Guardando…", () => void notice.start(CAFE)],
    [
      "Deshaciendo…",
      async () => {
        await finish(CAFE);
        notice.undo();
      },
    ],
    [
      "No se guardó Café. Revisa tu internet.",
      async () => {
        notice.start(CAFE);
        await answer(offline);
      },
    ],
    [
      "La cuenta está archivada.",
      async () => {
        notice.start(CAFE);
        await answer(rejected);
      },
    ],
  ])("pero «%s» se queda", async (expected, arrange) => {
    await arrange();

    await pass(60_000);

    expect(message()).toBe(expected);
  });

  test("uno para la pantalla siguiente cuenta desde que se llega a ella", async () => {
    notice.enter();
    await finish({ ...CAFE, showOnNext: true });
    await pass(60_000);
    notice.enter("/movimientos");

    const shown = await aroundDeadline();

    expect(shown).toEqual(["Café guardado", undefined]);
  });

  test("uno que terminó antes de cambiar de pantalla vuelve a contar en la siguiente", async () => {
    await finish({ ...CAFE, showOnNext: true });
    await pass(5_000);
    notice.enter("/movimientos");

    const shown = await aroundDeadline();

    expect(shown).toEqual(["Café guardado", undefined]);
  });

  test("uno que estaba detrás de un fallo cuenta desde que se ve", async () => {
    await rejectOverDone();
    await pass(60_000);
    notice.dismiss();

    const shown = await aroundDeadline();

    expect(shown).toEqual(["Café guardado", undefined]);
  });

  test("el tiempo de uno no le quita el suyo al que se hizo después", async () => {
    await finish(CAFE);
    await pass(5_000);
    await finish(CELULAR);

    const shown = await aroundDeadline();

    expect(shown).toEqual(["Celular guardado", undefined]);
  });

  test("el tiempo de uno no le quita el suyo al de la pantalla siguiente", async () => {
    await finish(CAFE);
    await pass(5_000);
    notice.enter("/movimientos");
    await finish(CELULAR);

    const shown = await aroundDeadline();

    expect(shown).toEqual(["Celular guardado", undefined]);
  });

  test("deshacer en el último momento no se interrumpe", async () => {
    await finish(CAFE);
    await pass(DONE_MS - 1);

    notice.undo();
    await pass(DONE_MS);
    const meanwhile = message();
    await answer(offline);

    expect(meanwhile).toBe("Deshaciendo…");
    expect(message()).toContain("No se deshizo.");
  });

  test("mientras algo lo retiene no se va, y al soltarlo vuelve a contar", async () => {
    await finish(CAFE);
    await pass(5_000);
    notice.keepOpen("pointer", true);
    await pass(60_000);
    notice.keepOpen("pointer", false);

    const shown = await aroundDeadline();

    expect(shown).toEqual(["Café guardado", undefined]);
  });

  test("si lo retienen dos cosas, soltar una no basta", async () => {
    await finish(CAFE);
    notice.keepOpen("pointer", true);
    notice.keepOpen("focus", true);

    notice.keepOpen("pointer", false);
    await pass(60_000);

    expect(message()).toBe("Café guardado");
  });

  test("soltar lo que no lo retenía no le da más tiempo", async () => {
    await finish(CAFE);
    await pass(5_000);

    notice.keepOpen("focus", false);
    await pass(3_000);

    expect(message()).toBeUndefined();
  });
});
