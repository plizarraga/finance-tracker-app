import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { alerts, button, tap, typeAmount } from "@/test/actions";
import { fail } from "@/test/stub-api";
import { onDesktop } from "@/test/viewport";
import { openCapture } from "../test/capture-page.ts";
import { NOON, PHONE_DUE, RENT_FAR, RENT_SOON, TODAY } from "../test/december-templates.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOON }));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const OPTION = "Es la del 1 de enero";
const isPressed = async () => (await button(OPTION)).getAttribute("aria-pressed");

test("si falta más de una semana, guardar sin tocar la opción no la adelanta", async () => {
  const { bodies } = await openCapture(RENT_FAR);
  const before = await isPressed();

  await tap("Guardar");

  expect(await button("Listo")).toBeTruthy();
  expect(before).toBe("false");
  expect(bodies("record")).toEqual([
    expect.not.objectContaining({ templateDueDate: expect.anything() }),
  ]);
  expect(screen.queryByText(OPTION)).toBeNull();
});

test("con la opción puesta cumple esa fecha, conserva el día de hoy y la confirmación lo dice", async () => {
  const { bodies } = await openCapture(RENT_FAR);
  await tap(OPTION);

  await tap("Guardar");

  expect(await button("Listo")).toBeTruthy();
  expect(screen.getByText(OPTION)).toBeTruthy();
  expect(bodies("record")).toEqual([
    expect.objectContaining({ date: TODAY, templateDueDate: "2027-01-01" }),
  ]);
});

test("en la computadora la opción es una fila más", async () => {
  onDesktop();
  const { bodies } = await openCapture(RENT_FAR);

  screen.getByRole("switch", { name: OPTION }).click();
  await tap("Guardar");

  expect(await button("Listo")).toBeTruthy();
  expect(bodies("record")).toEqual([expect.objectContaining({ templateDueDate: "2027-01-01" })]);
});

test("si falta una semana o menos cuenta sola: no hay opción, y la confirmación lo dice", async () => {
  const { bodies } = await openCapture({ ...RENT_SOON, cents: null });
  const option = screen.queryByRole("button", { name: /^Es la del/ });
  await typeAmount("8000");

  await tap("Guardar");

  expect(await screen.findByText("Es la del 29 de diciembre")).toBeTruthy();
  expect(option).toBeNull();
  expect(bodies("record")).toEqual([expect.objectContaining({ templateDueDate: "2026-12-29" })]);
});

test.each([
  ["toca hoy", PHONE_DUE],
  ["no tiene fecha", { ...PHONE_DUE, repeatMonths: null, nextDate: null, anchorDay: null }],
])("si %s, ni la opción ni la confirmación hablan de otra fecha", async (_, template) => {
  await openCapture(template);
  const option = screen.queryByRole("button", { name: /^Es la del/ });

  await tap("Guardar");

  expect(await button("Listo")).toBeTruthy();
  expect(option).toBeNull();
  expect(screen.queryByText(/^Es la del/)).toBeNull();
});

test("«Deshacer» vuelve al formulario con la opción como estaba", async () => {
  const { bodies } = await openCapture(RENT_FAR);
  await tap(OPTION);
  await tap("Guardar");

  await tap("Deshacer");

  await waitFor(async () => expect(await isPressed()).toBe("true"));
  expect(bodies("unrecord")).toEqual([{ id: bodies("record")[0]?.id }]);
});

test("mientras se guarda, la opción no pasa a la fecha que sigue", async () => {
  const { bodies, holdNextRecord } = await openCapture(RENT_FAR);
  const release = holdNextRecord();
  await tap(OPTION);
  const seen = new Set<string | null>();
  const watch = new MutationObserver(() => {
    for (const one of screen.queryAllByRole("button", { name: /^Es la del/ })) {
      seen.add(one.textContent);
    }
  });
  watch.observe(document.body, { childList: true, subtree: true, characterData: true });

  await tap("Guardar");
  await waitFor(() => expect(bodies("record")).toHaveLength(1));
  release();
  await button("Listo");
  watch.disconnect();

  expect([...seen]).toEqual([OPTION]);
});

test("si esa fecha ya se registró en otro lado, lo dice y se puede quitar la opción", async () => {
  const { bodies, answerNext } = await openCapture(RENT_FAR);
  await tap(OPTION);
  answerNext("record", () =>
    fail(409, "Esa fecha ya está registrada.", "template_already_recorded"),
  );
  await tap("Guardar");
  await screen.findByRole("alert");
  const errors = alerts();

  await tap(OPTION);
  await tap("Guardar");

  expect(await button("Listo")).toBeTruthy();
  expect(errors).toEqual(["Esa fecha ya está registrada."]);
  expect(bodies("record")[1]).not.toHaveProperty("templateDueDate");
});
