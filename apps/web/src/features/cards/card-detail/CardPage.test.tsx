import { screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { button, follow, link, tap, title } from "@/test/actions";
import { openApp } from "@/test/open-app";
import { cardApi } from "../test/card-api.ts";
import { dates, facts, openCard } from "../test/card-page.ts";
import { buildCard, buildStatement } from "../test/card.factory.ts";
import { CASH, NOON, PAGE } from "../test/december-card.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOON }));
afterEach(() => void vi.useRealTimers());

test("sin comparar enseña lo registrado hasta el corte y ofrece compararlo", async () => {
  openCard();

  expect(
    await screen.findByText("Es lo que registraste hasta el corte del 12 de diciembre"),
  ).toBeTruthy();
  expect(screen.getByText("$4,519.00", { selector: "p" })).toBeTruthy();
  expect(await link("Comparar con «Azul»")).toBeTruthy();
});

test("reparte el límite entre este corte, el siguiente y lo disponible", async () => {
  openCard();

  expect(await facts()).toEqual([
    "Debes en total $8,430.00",
    "Corte del 12 dicFalta lo que pide el banco $4,519.00",
    "Siguiente cortePaga a más tardar el 31 ene $3,911.00",
    "Disponible $41,570.00",
  ]);
});

test("si se pagó de más, en vez de deuda enseña el saldo a favor, sin signo", async () => {
  openCard({
    card: buildCard({
      owedCents: -5_000,
      availableCents: 5_005_000,
      currentStatement: buildStatement({ askedCents: -5_000, remainingCents: 0, afterCents: 0 }),
    }),
  });

  expect(await facts()).toEqual([
    "Saldo a tu favor $50.00",
    "Corte del 12 dicFalta lo que pide el banco $0.00",
    "Siguiente corteA tu favor $50.00",
    "Disponible $50,050.00",
  ]);
  expect(screen.queryByText(/^Faltan/)).toBeNull();
});

test("las fechas del corte se leen en orden, y cuántos días faltan", async () => {
  openCard();

  expect(await dates()).toEqual(["Corte 12 dic", "Fecha límite 31 dic", "Corte 12 ene"]);
  expect(screen.getByText("Faltan 9 días")).toBeTruthy();
});

test("sin día de corte no hay línea de fechas ni reparto entre cortes", async () => {
  openCard({
    card: buildCard({ statementDay: null, currentStatement: null, nextStatement: null }),
  });

  expect(await facts()).toEqual(["Debes en total $8,430.00", "Disponible $41,570.00"]);
  expect(screen.queryByRole("list", { name: "Fechas del corte" })).toBeNull();
});

test("antes del primer corte, todo lo que se debe es del siguiente", async () => {
  openCard({ card: buildCard({ currentStatement: null }) });

  expect(await facts()).toEqual([
    "Debes en total $8,430.00",
    "Siguiente cortePaga a más tardar el 31 ene $8,430.00",
    "Disponible $41,570.00",
  ]);
});

test("sin día de corte dice lo que se debe", async () => {
  openCard({
    card: buildCard({ statementDay: null, currentStatement: null, nextStatement: null }),
  });

  expect(await screen.findByText("Es lo que debes hoy")).toBeTruthy();
});

test.each([
  ["sin día de corte", { statementDay: null, nextStatement: null }, "Saldo a tu favor"],
  ["antes del primer corte", {}, "Saldo a tu favor. El primer corte es el 12 de enero de 2027."],
])("%s, lo pagado de más se enseña como saldo a favor, sin signo", async (_case, dates, text) => {
  openCard({ card: buildCard({ owedCents: -5_000, currentStatement: null, ...dates }) });

  expect(await screen.findByText(text, { selector: "p" })).toBeTruthy();
  expect(screen.getByText("$50.00", { selector: "p" })).toBeTruthy();
  expect(screen.queryByText(/Es lo que debes hoy/)).toBeNull();
});

test("sin día de corte lleva a capturarlo", async () => {
  openCard({
    card: buildCard({ statementDay: null, currentStatement: null, nextStatement: null }),
  });

  await follow("Capturar el día de corte");

  expect(await screen.findByLabelText("Día de corte")).toBeTruthy();
});

test("sin límite lleva a capturarlo", async () => {
  openCard({ card: buildCard({ limitCents: null, limits: [], availableCents: null }) });
  expect(await facts("Lo que debes")).toEqual([
    "Debes en total $8,430.00",
    "Corte del 12 dicFalta lo que pide el banco $4,519.00",
    "Siguiente cortePaga a más tardar el 31 ene $3,911.00",
    "Disponible Captura tu límite",
  ]);

  await follow(/Captura tu límite/);

  expect(await title("¿Cuál es tu límite?")).toBeTruthy();
});

test("si el primer corte todavía no llega, dice cuándo es y no hay qué comparar", async () => {
  openCard({ card: buildCard({ currentStatement: null }) });

  expect(
    await screen.findByText("Es lo que debes hoy. El primer corte es el 12 de enero de 2027."),
  ).toBeTruthy();
  expect(screen.queryByRole("link", { name: /Comparar/ })).toBeNull();
});

test("si no carga lo dice y ofrece reintentar", async () => {
  const api = cardApi();
  api.goDown();
  openApp(PAGE);

  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(await button("Reintentar")).toBeTruthy();
});

test("al reintentar con éxito se ve la tarjeta", async () => {
  const api = cardApi();
  api.goDown();
  openApp(PAGE);
  await button("Reintentar");
  api.comeBack();

  await tap("Reintentar");

  expect(await link("Comparar con «Azul»")).toBeTruthy();
});

test("una cuenta que no es de crédito no existe como tarjeta", async () => {
  cardApi();
  openApp(`/cuentas/tarjetas/${CASH}`);

  expect(await screen.findByText("Esta tarjeta no existe")).toBeTruthy();
});
