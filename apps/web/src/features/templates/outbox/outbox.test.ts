import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { createQueryClient } from "@/app/query-client";
import { templateApi } from "../test/template-api.ts";
import { CASH, FOOD, NOON, TODAY } from "../test/december-templates.ts";
import { USER } from "@/test/signed-in-api";
import { fail } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import { sessionQuery } from "@/features/auth/api/session.queries";
import type { MovementContent } from "@/features/movements/api/movement-writes";
import { outboxOf } from "./outbox.ts";

const COFFEE: MovementContent = {
  type: "expense",
  date: TODAY,
  cents: 5_750,
  accountId: CASH,
  categoryId: FOOD,
  name: "Café",
  note: "",
};
const FIRST = testId(901);
const SECOND = testId(902);
const SECOND_MS = 1_000;
const MINUTE = 60 * SECOND_MS;

let stops: (() => void)[] = [];

/** La app abierta en una pestaña, con la sesión ya confirmada. */
async function openTab(queryClient = createQueryClient()) {
  const outbox = outboxOf(queryClient);
  stops.push(outbox.start());
  // El resumen del correo no lo calcula el reloj de mentira: se espera a que avise.
  const claimed = new Promise<void>((resolve) => void outbox.subscribe(resolve));
  queryClient.setQueryData(sessionQuery.queryKey, USER);
  await claimed;
  await vi.advanceTimersByTimeAsync(0);
  return outbox;
}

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
  stops.forEach((stop) => stop());
  stops = [];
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
  await vi.advanceTimersByTimeAsync(4 * MINUTE);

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
  const { bodies, holdNextRecord } = templateApi();
  const release = holdNextRecord();
  const { register } = await openTab();
  void register(FIRST, COFFEE);
  const other = await openTab();
  await vi.advanceTimersByTimeAsync(SECOND_MS);

  release();
  await vi.advanceTimersByTimeAsync(SECOND_MS);

  expect(bodies("record")).toHaveLength(1);
  expect(other.getState().queue).toEqual([]);
});

test("sin candados, otra pestaña manda exactamente lo mismo y queda uno", async () => {
  const { bodies, stored, holdNextRecord } = templateApi();
  const release = holdNextRecord();
  const { register } = await openTab();
  void register(FIRST, COFFEE);
  await openTab();
  await vi.advanceTimersByTimeAsync(SECOND_MS);

  release();
  await vi.advanceTimersByTimeAsync(SECOND_MS);

  const sent = { id: FIRST, ...COFFEE };
  expect(bodies("record")).toEqual([sent, sent]);
  expect(stored()).toEqual([sent]);
});

test("si la respuesta tarda, dice que quedó en el teléfono y no lo manda otra vez", async () => {
  const { bodies, holdNextRecord } = templateApi();
  const { register, getState } = await openTab();
  const release = holdNextRecord();
  const result = register(FIRST, COFFEE);
  await vi.advanceTimersByTimeAsync(5 * SECOND_MS);
  release();

  await vi.advanceTimersByTimeAsync(SECOND_MS);

  expect(await result).toBe("kept");
  expect(getState().queue).toEqual([]);
  expect(bodies("record")).toHaveLength(1);
});

test("deshacerlo a medio envío lo borra al llegar la respuesta", async () => {
  const { bodies, holdNextRecord } = templateApi();
  const { register, discard, getState } = await openTab();
  const release = holdNextRecord();
  void register(FIRST, COFFEE);
  await vi.advanceTimersByTimeAsync(5 * SECOND_MS);
  discard(FIRST);

  release();
  await vi.advanceTimersByTimeAsync(SECOND_MS);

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
  await vi.advanceTimersByTimeAsync(SECOND_MS);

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
