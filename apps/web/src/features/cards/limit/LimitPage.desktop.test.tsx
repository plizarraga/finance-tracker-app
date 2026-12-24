import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { alerts, follow, tap, title } from "@/test/actions";
import { field, fill, valueOf } from "@/test/fields";
import { fail } from "@/test/stub-api";
import { onDesktop } from "@/test/viewport";
import { openCard } from "../test/card-page.ts";
import { buildCard } from "../test/card.factory.ts";
import type { CardApiOptions } from "../test/card-api.ts";
import { NOON } from "../test/december-card.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOON });
  onDesktop();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const LIMIT = "Nuevo límite";

async function openLimit(options?: CardApiOptions) {
  const opened = openCard(options);
  await follow(/Disponible de/);
  await title("Límite de «Azul»");
  return opened;
}

test("se escribe en un campo que ya tiene el foco, sin teclado en pantalla", async () => {
  await openLimit();

  const input = await field(LIMIT);

  expect(document.activeElement).toBe(input);
  expect(screen.queryByRole("button", { name: "Punto decimal" })).toBeNull();
});

test("la nota del campo dice cuál es el de hoy", async () => {
  await openLimit();

  const describedBy = (await field(LIMIT)).getAttribute("aria-describedby") ?? "";

  expect(document.getElementById(describedBy)?.textContent).toBe("Hoy es de $50,000.00");
});

test("se guarda en centavos y vuelve a la tarjeta", async () => {
  const { bodies } = await openLimit();
  await fill(LIMIT, "60000.5");

  await tap("Guardar");

  expect(await title("Azul")).toBeTruthy();
  expect(bodies("limit")).toEqual([{ cents: 6_000_050 }]);
});

test("Enter guarda", async () => {
  const { bodies } = await openLimit();

  await userEvent.type(await field(LIMIT), "60000{Enter}");

  expect(await title("Azul")).toBeTruthy();
  expect(bodies("limit")).toEqual([{ cents: 6_000_000 }]);
});

test.each([
  ["sin monto", ""],
  ["en cero", "0"],
])("%s no guarda", async (_case, text) => {
  const { bodies } = await openLimit();

  await userEvent.type(await field(LIMIT), `${text}{Enter}`);

  expect(await title("Límite de «Azul»")).toBeTruthy();
  expect(bodies("limit")).toEqual([]);
});

test("los miles se separan al salir, y al volver siguen hasta que se escribe", async () => {
  await openLimit();
  await fill(LIMIT, "60000");
  const typed = await valueOf(LIMIT);
  await userEvent.tab();
  await userEvent.click(await field(LIMIT));
  const back = await valueOf(LIMIT);

  await userEvent.keyboard("{End}{Backspace}");

  expect([typed, back, await valueOf(LIMIT)]).toEqual(["$60000", "$60,000.00", "$60000.0"]);
});

test("al corregir en medio, el cursor sigue en su lugar aunque se quiten las comas", async () => {
  await openLimit();
  await fill(LIMIT, "60000");
  await userEvent.tab();

  // «$60,0|00.00»
  await userEvent.type(await field(LIMIT), "12", {
    initialSelectionStart: 5,
    initialSelectionEnd: 5,
  });

  expect(await valueOf(LIMIT)).toBe("$6001200.00");
});

test("si la API lo rechaza se ve por qué y se conserva lo escrito", async () => {
  const { failNext } = await openLimit();
  await fill(LIMIT, "60000");
  failNext(() => fail(422, "Ese límite no se puede guardar.", "invalid"));

  await tap("Guardar");

  await screen.findByRole("alert");
  expect(alerts()).toEqual(["Ese límite no se puede guardar."]);
  expect(await valueOf(LIMIT)).toBe("$60,000.00");
});

test("sin límite todavía, dice dónde encontrarlo", async () => {
  openCard({ card: buildCard({ limitCents: null, limits: [], availableCents: null }) });
  await follow(/Captura tu límite/);

  const input = await field("Límite");

  const describedBy = input.getAttribute("aria-describedby") ?? "";
  expect(document.getElementById(describedBy)?.textContent).toBe(
    "Viene en tu estado de cuenta como límite de crédito",
  );
});
