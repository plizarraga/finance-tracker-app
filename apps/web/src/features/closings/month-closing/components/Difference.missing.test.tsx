import { screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { button } from "@/test/actions";
import { valueOf } from "@/test/fields";
import { openApp } from "@/test/open-app";
import { closingApi } from "../../test/closing-api.ts";
import {
  answer,
  CARD,
  CASH,
  endClosingDay,
  LUNCH,
  NOMINA,
  PAGE,
  pageOf,
  startClosingDay,
  tap,
} from "../../test/closing-page.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(startClosingDay);
afterEach(endClosingDay);

describe("«Registrar el que falta»", () => {
  test("abre Otro con lo que falta y al guardar vuelve a la cuenta ya cuadrada", async () => {
    const api = closingApi({ accounts: [NOMINA, CASH] });
    const router = openApp(pageOf(CASH.id));
    await answer("¿Cuánto efectivo tienes hoy?", "380");

    await tap("Registrar el que falta");
    await tap("Elige la categoría");
    await tap("Comida");
    await tap("Guardar");

    expect(await screen.findByText("Cuadra al centavo")).toBeTruthy();
    expect(router.state.location.search).toBe(`?cuenta=${CASH.id}`);
    expect(api.bodies("create")).toMatchObject([
      { type: "expense", cents: 12_000, accountId: CASH.id },
    ]);
  });

  test("recuerda poner la fecha si fue en el mes que se cierra", async () => {
    closingApi({ accounts: [CASH] });
    openApp(PAGE);
    await answer("¿Cuánto efectivo tienes hoy?", "380");

    await tap("Registrar el que falta");

    expect(await screen.findByText("Si fue en diciembre, cambia la fecha.")).toBeTruthy();
  });

  test("en la tarjeta con más disponible es un pago hacia ella", async () => {
    closingApi({ accounts: [NOMINA, CARD], movements: [{ ...LUNCH, accountId: CARD.id }] });
    openApp(pageOf(CARD.id));
    await answer("¿Cuánto crédito disponible tienes hoy en «Azul»?", "50000");

    await tap("Registrar el que falta");

    expect(await button("A dónde va: Azul")).toBeTruthy();
    expect(await valueOf("Monto")).toBe("$90.50");
  });
});
