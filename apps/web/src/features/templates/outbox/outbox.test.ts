import { buildNewExpense } from "contract/test";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { createQueryClient } from "@/app/query-client";
import { templateApi } from "../test/template-api.ts";
import { NOON, TODAY } from "../test/december-templates.ts";
import { fillStorage } from "@/test/full-storage";
import { USER } from "@/test/signed-in-api";
import { fail } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import { sessionQuery } from "@/features/auth/api/session.queries";
import { outboxOf } from "./outbox.ts";

const { type, date, cents, accountId, categoryId } = buildNewExpense();
const COFFEE = { type, date, cents, accountId, categoryId, name: "Café", note: "" };
/** Dos fechas de la misma plantilla. */
const NOVEMBER = { ...COFFEE, templateId: testId(301), templateDueDate: "2026-11-22" };
const DECEMBER = { ...NOVEMBER, templateDueDate: TODAY };
const FIRST = testId(901);
const SECOND = testId(902);
/** El Café como llega al servidor. */
const SENT = { id: FIRST, ...COFFEE };
const SECOND_MS = 1_000;
const MINUTE = 60 * SECOND_MS;

let stops: (() => void)[] = [];

function closeTabs() {
  stops.forEach((stop) => stop());
  stops = [];
}

/** La app abierta en una pestaña, con la sesión ya confirmada. */
async function openTab(queryClient = createQueryClient()) {
  const outbox = outboxOf(queryClient);
  stops.push(outbox.start());
  // El resumen del correo no lo calcula el reloj de mentira: se espera a que avise.
  const claimed = new Promise<void>((resolve) => void outbox.subscribe(resolve));
  queryClient.setQueryData(sessionQuery.queryKey, USER);
  await claimed;
  await wait(0);
  return outbox;
}

/** La app recién abierta, sin saber todavía si la sesión sigue. */
function openUnconfirmed() {
  const queryClient = createQueryClient();
  const outbox = outboxOf(queryClient);
  stops.push(outbox.start());
  return { ...outbox, queryClient };
}

/** Las dos fechas por enviar, en orden, y sin red. */
async function keepBothDates() {
  const api = templateApi();
  const outbox = await openTab();
  api.disconnect();
  await outbox.register(FIRST, NOVEMBER);
  await outbox.register(SECOND, DECEMBER);
  return { ...api, ...outbox };
}

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

/** Una pestaña lo manda, la respuesta no llega hasta `release`, y mientras se abre otra. */
async function sendFromTwoTabs() {
  const api = templateApi();
  const release = api.holdNextRecord();
  const { register } = await openTab();
  void register(FIRST, COFFEE);
  const other = await openTab();
  await wait(SECOND_MS);
  return { ...api, release, other };
}

/** Uno por enviar y la sesión vencida. `shown` son los que se han enseñado desde entonces. */
async function expireWithOne() {
  const { answerNext } = templateApi();
  const queryClient = createQueryClient();
  const { register, getState, subscribe } = await openTab(queryClient);
  answerNext("record", () => fail(503));
  await register(FIRST, COFFEE);
  queryClient.setQueryData(sessionQuery.queryKey, null);
  const shown: number[] = [];
  subscribe(() => void shown.push(getState().queue.length));
  return { queryClient, shown };
}

/** Las fechas de la plantilla que se mandaron, en orden. */
const dueDates = (bodies: Record<string, unknown>[]) =>
  bodies.map(({ templateDueDate }) => templateDueDate);

const monthClosed = () => fail(409, "Noviembre ya está cerrado.", "month_closed");

/** Los candados del navegador, que comparten las pestañas. */
function stubLocks() {
  const turns = new Map<string, Promise<unknown>>();
  const request = (name: string, work: () => Promise<unknown>) => {
    const turn = (turns.get(name) ?? Promise.resolve()).then(work);
    turns.set(
      name,
      turn.catch(() => undefined),
    );
    return turn;
  };
  Object.defineProperty(navigator, "locks", { configurable: true, value: { request } });
}

beforeEach(() => void vi.useFakeTimers({ now: NOON }));
afterEach(() => {
  closeTabs();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, "locks");
});

test("sin respuesta reintenta solo, cada vez más espaciado", async () => {
  const { requests, disconnect } = templateApi();
  const { register } = await openTab();
  disconnect();
  const kept = register(FIRST, COFFEE);
  await wait(4 * MINUTE);

  const tries = requests.filter((request) => request === "POST /movements");

  expect(await kept).toBe("kept");
  expect(tries).toHaveLength(5);
});

test("si el servidor falla con uno, manda los que siguen", async () => {
  const { answerNext, stored } = templateApi();
  const { register } = await openTab();
  answerNext("record", () => fail(503));
  await register(FIRST, COFFEE);
  answerNext("record", () => fail(503));

  await register(SECOND, COFFEE);

  expect(stored()).toEqual([expect.objectContaining({ id: SECOND })]);
});

test("con uno a medio envío, otra pestaña espera y no lo manda otra vez", async () => {
  stubLocks();
  const { bodies, release, other } = await sendFromTwoTabs();

  release();
  await wait(SECOND_MS);

  expect(bodies("record")).toHaveLength(1);
  expect(other.getState().queue).toEqual([]);
});

test("sin candados, otra pestaña manda exactamente lo mismo y queda uno", async () => {
  const { bodies, stored, release } = await sendFromTwoTabs();

  release();
  await wait(SECOND_MS);

  expect(bodies("record")).toEqual([SENT, SENT]);
  expect(stored()).toEqual([SENT]);
});

test("si la respuesta tarda, dice que quedó en el teléfono y no lo manda otra vez", async () => {
  const { bodies, holdNextRecord } = templateApi();
  const { register, getState } = await openTab();
  const release = holdNextRecord();
  const result = register(FIRST, COFFEE);
  await wait(5 * SECOND_MS);
  release();

  await wait(SECOND_MS);

  expect(await result).toBe("kept");
  expect(getState().queue).toEqual([]);
  expect(bodies("record")).toHaveLength(1);
});

test("deshacerlo a medio envío lo borra al llegar la respuesta", async () => {
  const { bodies, holdNextRecord } = templateApi();
  const { register, discard, getState } = await openTab();
  const release = holdNextRecord();
  void register(FIRST, COFFEE);
  await wait(5 * SECOND_MS);
  discard(FIRST);

  release();
  await wait(SECOND_MS);

  expect(bodies("unrecord")).toEqual([{ id: FIRST }]);
  expect(getState()).toMatchObject({ queue: [], isUndoing: false });
});

test("deshacer uno que pudo haber llegado lo borra al volver la red", async () => {
  const { stored, loseNextAnswer, reconnect, bodies } = templateApi();
  const { register, discard } = await openTab();
  loseNextAnswer();
  await register(FIRST, COFFEE);
  discard(FIRST);

  reconnect();
  await wait(SECOND_MS);

  expect(stored()).toEqual([]);
  expect(bodies("record")).toHaveLength(1);
});

test("sin sesión no se manda ni se pierde", async () => {
  const { answerNext, bodies } = templateApi();
  const { register, getState } = await openTab();
  answerNext("record", () => fail(401));

  await register(FIRST, COFFEE);

  expect(bodies("record")).toHaveLength(1);
  expect(getState().queue).toEqual([expect.objectContaining({ id: FIRST, content: COFFEE })]);
});

test("una respuesta que ya venía en camino no dice que volvió la red", async () => {
  templateApi();
  const queryClient = createQueryClient();
  const { getState } = await openTab(queryClient);
  const late = Promise.withResolvers<string>();
  const fetching = queryClient.fetchQuery({ queryKey: ["late"], queryFn: () => late.promise });
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  window.dispatchEvent(new Event("offline"));

  late.resolve("algo");
  await fetching;

  expect(getState().isOffline).toBe(true);
});

test("si falla una fecha de la plantilla, la siguiente espera y llegan en orden", async () => {
  const { answerNext, bodies } = templateApi();
  const { register } = await openTab();
  answerNext("record", () => fail(503));
  await register(FIRST, NOVEMBER);
  answerNext("record", () => fail(503));
  await register(SECOND, DECEMBER);

  await wait(MINUTE);

  const [november, december] = [NOVEMBER.templateDueDate, DECEMBER.templateDueDate];
  expect(dueDates(bodies("record"))).toEqual([november, november, november, december]);
});

test("con una fecha a medio envío, la siguiente sale en cuanto termina", async () => {
  const { holdNextRecord, stored } = templateApi();
  const release = holdNextRecord();
  const { register } = await openTab();
  void register(FIRST, NOVEMBER);
  void register(SECOND, DECEMBER);
  await wait(SECOND_MS);

  release();
  await wait(SECOND_MS);

  expect(dueDates(stored())).toEqual([NOVEMBER.templateDueDate, DECEMBER.templateDueDate]);
});

test("si una fecha no se acepta, la siguiente espera a que se corrija", async () => {
  const { answerNext, reconnect, register, stored } = await keepBothDates();
  answerNext("record", monthClosed);
  reconnect();
  await wait(MINUTE);
  const meanwhile = stored();

  await register(FIRST, { ...NOVEMBER, date: TODAY });
  await wait(SECOND_MS);

  expect(meanwhile).toEqual([]);
  expect(dueDates(stored())).toEqual([NOVEMBER.templateDueDate, DECEMBER.templateDueDate]);
});

test("si la que no se aceptó se quita, la siguiente se envía", async () => {
  const { answerNext, reconnect, discard, stored } = await keepBothDates();
  answerNext("record", monthClosed);
  reconnect();
  await wait(SECOND_MS);

  discard(FIRST);
  await wait(SECOND_MS);

  expect(dueDates(stored())).toEqual([DECEMBER.templateDueDate]);
});

test("si esa fecha ya estaba registrada, la siguiente no espera", async () => {
  const { answerNext, reconnect, stored } = await keepBothDates();
  answerNext("record", () => fail(409, "Ya está registrada.", "template_already_recorded"));

  reconnect();
  await wait(SECOND_MS);

  expect(dueDates(stored())).toEqual([DECEMBER.templateDueDate]);
});

test("si al abrir no se pudo confirmar la sesión, reintenta solo, cada vez más espaciado", async () => {
  const { requests, disconnect } = templateApi();
  disconnect();
  const { register } = openUnconfirmed();
  await register(FIRST, COFFEE);
  closeTabs();
  requests.length = 0;
  openUnconfirmed();

  await wait(2 * MINUTE);

  expect(requests).toEqual(["/session", "/session", "/session"]);
});

test("con el teléfono lleno, deshacer uno que pudo llegar lo borra", async () => {
  const { loseNextAnswer, stored } = templateApi();
  const { register, discard, getState } = await openTab();
  loseNextAnswer();
  await register(FIRST, COFFEE);
  fillStorage();

  discard(FIRST);
  await wait(MINUTE);

  expect(getState().queue).toEqual([]);
  expect(stored()).toEqual([]);
});

test("si no cabe por qué no se aceptó, se dice igual y no se manda sin fin", async () => {
  const { answerNext, bodies } = templateApi();
  const { register, getState } = await openTab();
  answerNext("record", () => fail(503));
  await register(FIRST, COFFEE);
  fillStorage();
  answerNext("record", monthClosed);

  await wait(10 * MINUTE);

  const rejection: unknown = expect.objectContaining({ code: "month_closed" });
  expect(bodies("record")).toHaveLength(2);
  expect(getState().queue).toEqual([expect.objectContaining({ rejection })]);
});

test("lo registrado antes de confirmar la sesión que ya estaba abierta se envía", async () => {
  const { stored, disconnect, reconnect } = templateApi();
  disconnect();
  const { register } = openUnconfirmed();
  await register(FIRST, COFFEE);

  reconnect();

  await vi.waitFor(() => expect(stored()).toHaveLength(1));
  expect(stored()).toEqual([SENT]);
});

test("si entra otra persona, nunca se le enseña lo que estaba por enviarse", async () => {
  const { queryClient, shown } = await expireWithOne();

  queryClient.setQueryData(sessionQuery.queryKey, { ...USER, email: "otra@example.com" });
  await vi.waitFor(() => expect(localStorage.getItem(`outbox:${FIRST}`)).toBeNull());

  expect(shown.length).toBeGreaterThan(0);
  expect(shown).not.toContain(1);
});
