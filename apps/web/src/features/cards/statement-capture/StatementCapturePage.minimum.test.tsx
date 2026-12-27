import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { alerts, button, follow, tap, title, typeAmount, typedAmount } from "@/test/actions";
import { errorOf, fill, valueOf } from "@/test/fields";
import { fail } from "@/test/stub-api";
import { onDesktop } from "@/test/viewport";
import { openCapture, openCard } from "../test/card-page.ts";
import { buildCaptured, buildCard, buildStatement } from "../test/card.factory.ts";
import { NOON } from "../test/december-card.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOON }));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const ASKS = "¿Cuánto te pide «Azul»?";
const MINIMUM = "¿Cuál es el pago mínimo?";
const WITH_MINIMUM = buildCard({
  currentStatement: buildStatement({
    askedCents: 433_900,
    remainingCents: 433_900,
    captured: buildCaptured({ bankCents: 433_900, minimumCents: 42_000 }),
  }),
});
const overStatement = () => fail(422, "No puede pasar de $4,339.00.", "minimum_over_statement");

async function openCaptured() {
  const opened = openCard({ card: WITH_MINIMUM });
  await follow(/Lo que pide el banco/);
  return opened;
}
const savedMinimum = (bodies: Awaited<ReturnType<typeof openCapture>>["bodies"], cents: unknown) =>
  waitFor(() =>
    expect(bodies("capture")).toEqual([expect.objectContaining({ minimumCents: cents })]),
  );

test("en el teléfono se captura en su propia pantalla y se guarda con el corte", async () => {
  const { bodies } = await openCapture();
  await typeAmount("4339");

  await tap("Pago mínimo");
  await title(MINIMUM);
  expect(
    screen.getByText("«Pago mínimo» en tu estado de cuenta del 12 de diciembre. Es opcional."),
  ).toBeTruthy();
  await typeAmount("420.50");
  await tap("Listo");

  await title(ASKS);
  expect(await typedAmount()).toBe("$4,339");
  expect(await button("Pago mínimo de $420.50")).toBeTruthy();
  await tap("Guardar");
  await savedMinimum(bodies, 42_050);
});

test("volver sin tocar Listo no cambia nada", async () => {
  const { router } = await openCapture();
  await typeAmount("4339");
  await tap("Pago mínimo");
  await title(MINIMUM);
  await typeAmount("420");

  await router.navigate(-1);

  await title(ASKS);
  expect(await typedAmount()).toBe("$4,339");
  expect(await button("Pago mínimo")).toBeTruthy();
});

test("sin él, el corte se guarda igual", async () => {
  const { bodies } = await openCapture();
  await typeAmount("4339");

  await tap("Guardar");

  await savedMinimum(bodies, null);
});

test("se quita dejándolo vacío", async () => {
  const { bodies } = await openCaptured();
  await tap("Pago mínimo de $420");
  await title(MINIMUM);
  for (let i = 0; i < 3; i++) await tap("Borrar");

  await tap("Listo");

  expect(await button("Pago mínimo")).toBeTruthy();
  await tap("Guardar");
  await savedMinimum(bodies, null);
});

test("no puede pasar de lo que pide el banco", async () => {
  const { sent } = await openCapture();
  await typeAmount("4339");
  await tap("Pago mínimo");
  await title(MINIMUM);
  await typeAmount("4339.01");
  await tap("Listo");

  expect(alerts()).toEqual(["El pago mínimo no puede pasar de lo que pide el banco: $4,339.00."]);
  expect(await title(MINIMUM)).toBeTruthy();
  expect(sent).toEqual([]);
});

test("si después se baja lo que pide el banco, lo dice junto al mínimo y no guarda", async () => {
  const { sent } = await openCaptured();
  await tap("Borrar");
  await tap("Borrar");

  await tap("Guardar");

  expect(
    await screen.findByRole("button", {
      name: "Pago mínimo de $420",
      description: "El pago mínimo no puede pasar de lo que pide el banco: $43.00.",
    }),
  ).toBeTruthy();
  expect(sent).toEqual([]);
});

test("si el banco no pide nada, no se pregunta ni se guarda el que había", async () => {
  const { bodies } = await openCaptured();
  for (let i = 0; i < 4; i++) await tap("Borrar");
  await typeAmount("0");

  expect(screen.queryByRole("button", { name: /^Pago mínimo/ })).toBeNull();

  await tap("Guardar");
  await savedMinimum(bodies, null);
});

test("lo que la API no acepta del mínimo sale junto a él", async () => {
  const { failNext } = await openCaptured();
  failNext(overStatement);

  await tap("Guardar");

  expect(
    await screen.findByRole("button", {
      name: "Pago mínimo de $420",
      description: "No puede pasar de $4,339.00.",
    }),
  ).toBeTruthy();
});

test("en la computadora es una fila opcional del mismo formulario", async () => {
  onDesktop();
  const { bodies } = await openCaptured();
  expect(await valueOf("Pago mínimo")).toBe("$420.00");
  expect(screen.getByLabelText("Pago mínimo")).toHaveProperty("placeholder", "$0.00");
  expect(screen.getByText("Opcional")).toBeTruthy();

  await fill("Pago mínimo", "500");
  await tap("Guardar");

  await savedMinimum(bodies, 50_000);
});

test("en la computadora el error sale en su fila", async () => {
  onDesktop();
  const { sent } = await openCaptured();
  await fill("Pago mínimo", "5000");

  await tap("Guardar");

  expect(await errorOf("Pago mínimo")).toBe(
    "El pago mínimo no puede pasar de lo que pide el banco: $4,339.00.",
  );
  expect(sent).toEqual([]);
});
