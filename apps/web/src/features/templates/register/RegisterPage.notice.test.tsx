import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { DONE_MS, HOLD_MS } from "@/core/notice/action-notice";
import { button, tap } from "@/test/actions";
import { NOON } from "../test/december-templates.ts";
import { openRegister } from "../test/register-page.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(
  () =>
    void vi.useFakeTimers({
      toFake: ["Date", "setTimeout", "clearTimeout"],
      shouldAdvanceTime: true,
      now: NOON,
    }),
);
afterEach(() => void vi.useRealTimers().restoreAllMocks());

const DONE = "Café, $57.50 guardado";
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const isShown = () => screen.queryByText(DONE) !== null;

async function record() {
  openRegister();
  await tap(/^Café/);
  return screen.findByText(DONE);
}
/** Si sigue a la vista poco antes de los 8 segundos y poco después: el reloj también avanza solo. */
async function aroundDeadline() {
  await pass(DONE_MS - 1_000);
  const before = isShown();
  await pass(1_500);
  return [before, isShown()];
}

test("el aviso de lo registrado se va solo", async () => {
  await record();

  const shown = await aroundDeadline();

  expect(shown).toEqual([true, false]);
});

test("con el puntero encima no se va, y al salir vuelve a contar", async () => {
  const message = await record();
  await userEvent.hover(message);
  await pass(60_000);
  await userEvent.unhover(message);

  const shown = await aroundDeadline();

  expect(shown).toEqual([true, false]);
});

test("con el foco del teclado en «Deshacer» no se va, y al salir vuelve a contar", async () => {
  await record();
  const undo = await button("Deshacer");
  while (document.activeElement !== undo) await userEvent.tab();
  await pass(60_000);
  await userEvent.tab();

  const shown = await aroundDeadline();

  expect(shown).toEqual([true, false]);
});

test("con el dedo encima no se va, y al levantarlo vuelve a contar", async () => {
  const message = await record();
  const user = userEvent.setup();
  await user.pointer({ keys: "[TouchA>]", target: message });
  await pass(60_000);
  await user.pointer({ keys: "[/TouchA]", target: message });

  const shown = await aroundDeadline();

  expect(shown).toEqual([true, false]);
});

test("con la app en segundo plano no se va, y al volver vuelve a contar", async () => {
  await record();
  const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  fireEvent(document, new Event("visibilitychange", { bubbles: true }));
  await pass(60_000);
  visibility.mockReturnValue("visible");
  fireEvent(document, new Event("visibilitychange", { bubbles: true }));

  const shown = await aroundDeadline();

  expect(shown).toEqual([true, false]);
});

test.each([
  ["con el puntero", () => tap("Deshacer")],
  [
    "con el teclado",
    async () => {
      const undo = await button("Deshacer");
      while (document.activeElement !== undo) await userEvent.tab();
      await userEvent.keyboard("{Enter}");
    },
  ],
])("deshacer uno %s no deja detenido el que sigue", async (_, undoIt) => {
  await record();
  await undoIt();
  await waitFor(() => expect(screen.queryByText(/guardado|Deshaciendo/)).toBeNull());
  await pass(HOLD_MS);
  await tap(/^Café/);
  await screen.findByText(DONE);

  const shown = await aroundDeadline();

  expect(shown).toEqual([true, false]);
});
