import { screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { button } from "@/test/actions";
import { openApp } from "@/test/open-app";
import { fail } from "@/test/stub-api";
import { closingApi } from "../../test/closing-api.ts";
import {
  answer,
  answered,
  CASH,
  endClosingDay,
  LUNCH,
  NOMINA,
  PAGE,
  pageOf,
  startClosingDay,
  tap,
  TAXI,
} from "../../test/closing-page.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(startClosingDay);
afterEach(endClosingDay);

const QUESTION = "¿Cuánto hay hoy en «Nómina»?";

test("marcar en la lista solo ayuda a buscar: no manda nada", async () => {
  const api = closingApi({ accounts: [NOMINA], movements: [LUNCH, TAXI] });
  openApp(PAGE);
  await answer(QUESTION, "9000");
  await tap(/^Comida corrida/);
  const sentBefore = api.bodies("check");

  await tap("Ver los que no marqué");

  expect(await button("Aún no aparece: Taxi")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /^Comida corrida/ })).toBeNull();
  expect(api.bodies("check")).toEqual(sentBefore);
});

test("el efectivo no ofrece apartar lo que no aparece en un banco", async () => {
  closingApi({ accounts: [CASH], movements: [{ ...LUNCH, accountId: CASH.id }] });
  openApp(PAGE);
  await answer("¿Cuánto efectivo tienes hoy?", "300");
  await screen.findByText("Marca los que recuerdas.");

  await tap("Ver los que no marqué");

  expect(await screen.findByRole("link", { name: "Corregir Comida corrida" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Aún no aparece/ })).toBeNull();
});

describe("ver también el mes anterior", () => {
  const november = { ...TAXI, name: "Renta", date: "2026-11-20" };

  test("agrega sus movimientos a la lista", async () => {
    closingApi({
      accounts: [NOMINA],
      movements: [november],
      answers: { [NOMINA.id]: answered(1) },
    });
    openApp(PAGE);

    await tap("Ver también noviembre");

    expect(await button(/^Renta/)).toBeTruthy();
  });

  test("si no se sabe si noviembre está cerrado, lo dice y se puede reintentar", async () => {
    const api = closingApi({ accounts: [NOMINA], answers: { [NOMINA.id]: answered(1) } });
    api.failNext("list", () => fail());
    openApp(pageOf(NOMINA.id));
    await screen.findByText("No se pudo saber si noviembre se puede revisar.");

    await tap("Reintentar");

    expect(await button("Ver también noviembre")).toBeTruthy();
  });
});
