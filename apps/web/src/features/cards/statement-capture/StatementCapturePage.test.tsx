import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { alerts, follow, link, tap, typeAmount, typedAmount } from "@/test/actions";
import { fail, offline } from "@/test/stub-api";
import { openCapture, openCard } from "../test/card-page.ts";
import { buildCard } from "../test/card.factory.ts";
import { BALANCED, NOON, PAGE, TODAY } from "../test/december-card.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOON }));
afterEach(() => void vi.useRealTimers());

const badDueDate = () => fail(422, "Es anterior al corte.", "due_date_before_statement");

test("dice en qué renglón del estado de cuenta viene el monto", async () => {
  await openCapture();

  expect(
    screen.getByText("«Pago para no generar intereses» en tu estado de cuenta del 12 de diciembre"),
  ).toBeTruthy();
});

test("si cuadra, vuelve a la tarjeta con lo que falta por pagar", async () => {
  const { router, bodies } = await openCapture();
  await typeAmount("4339");

  await tap("Guardar");

  expect(await link("Ya la pagué")).toBeTruthy();
  expect(router.state.location.pathname).toBe(PAGE);
  expect(bodies("capture")).toEqual([
    { today: TODAY, bankCents: 433_900, dueDate: "2026-12-31", minimumCents: null },
  ]);
});

test("sin monto no guarda", async () => {
  const { sent } = await openCapture();

  await tap("Guardar");

  expect(await typedAmount()).toBe("$0");
  expect(sent).toEqual([]);
});

test("en cero, tecleado desde el teclado de la computadora, sí guarda", async () => {
  const { bodies } = await openCapture();
  fireEvent.keyDown(window, { key: "0" });

  await tap("Guardar");

  await waitFor(() =>
    expect(bodies("capture")).toEqual([expect.objectContaining({ bankCents: 0 })]),
  );
});

test("una fecha límite anterior al corte no se acepta", async () => {
  await openCapture();
  await tap(/Paga a más tardar el 31 dic/);
  const date = await screen.findByLabelText("Fecha límite");
  fireEvent.change(date, { target: { value: "2026-12-01" } });

  await tap("Listo");

  expect((await screen.findByRole("alert")).textContent).toContain("12 de diciembre");
});

test("la fecha límite se corrige en la misma hoja y se guarda la nueva", async () => {
  const { bodies } = await openCapture();
  await typeAmount("5");
  await tap(/Paga a más tardar el 31 dic/);
  const date = await screen.findByLabelText("Fecha límite");
  fireEvent.change(date, { target: { value: "2026-12-01" } });
  await tap("Listo");
  fireEvent.change(date, { target: { value: "2027-01-02" } });
  await tap("Listo");

  await tap("Guardar");

  await waitFor(() =>
    expect(bodies("capture")).toEqual([expect.objectContaining({ dueDate: "2027-01-02" })]),
  );
});

test("sin red lo dice y conserva lo tecleado", async () => {
  const { failNext } = await openCapture();
  await typeAmount("4339");
  failNext(offline);

  await tap("Guardar");

  expect((await screen.findByRole("alert")).textContent).toContain("No hay conexión");
  expect(await typedAmount()).toBe("$4,339");
});

test("si la fecha límite no se acepta, el error sale junto a ella", async () => {
  const { failNext } = await openCapture();
  await typeAmount("4339");
  failNext(badDueDate);

  await tap("Guardar");

  expect(
    await screen.findByRole("button", {
      name: /^Paga a más tardar el/,
      description: "Es anterior al corte.",
    }),
  ).toBeTruthy();
  expect(alerts()).toEqual(["Es anterior al corte."]);
});

test.each([
  ["sin red", offline],
  ["porque no se aceptó la fecha límite", badDueDate],
])("lo que no se guardó %s se puede repetir", async (_, respond) => {
  const { failNext } = await openCapture();
  await typeAmount("4339");
  failNext(respond);
  await tap("Guardar");
  await screen.findByRole("alert");

  await tap("Guardar");

  expect(await link("Ya la pagué")).toBeTruthy();
});

test("lo capturado se corrige desde la tarjeta", async () => {
  openCard({ card: buildCard({ currentStatement: BALANCED }) });

  await follow(/Lo que pide el banco/);

  expect(await typedAmount()).toBe("$4,339");
});
