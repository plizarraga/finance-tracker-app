import { screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { button } from "@/test/actions";
import { openApp } from "@/test/open-app";
import { fail } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import { closingApi, INCOME_CATEGORY } from "../../test/closing-api.ts";
import {
  answer,
  answered,
  CASH,
  endClosingDay,
  LUNCH,
  NOMINA,
  PAGE,
  startClosingDay,
  tap,
  TAXI,
} from "../../test/closing-page.ts";
import {
  duplicateHint,
  inTransitHint,
  otherAccountHint,
  yieldHint,
} from "../../test/closing.factory.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(startClosingDay);
afterEach(endClosingDay);

const QUESTION = "¿Cuánto hay hoy en «Nómina»?";

describe("un duplicado", () => {
  const TWIN = { ...TAXI, id: testId(3) };
  /** Nómina con el taxi registrado dos veces. */
  const twiceApi = () =>
    closingApi({
      accounts: [NOMINA],
      movements: [TAXI, TWIN],
      hints: { [NOMINA.id]: [duplicateHint(TAXI, TWIN)] },
    });

  test("no se borra hasta confirmarlo", async () => {
    const api = twiceApi();
    openApp(PAGE);
    await answer(QUESTION, "9820");

    await tap("Sí, borrar uno");

    expect(await screen.findByRole("dialog", { name: "¿Borrar «Taxi»?" })).toBeTruthy();
    expect(api.bodies("delete")).toEqual([]);
  });

  test("al borrarlo vuelve a comprobar sin preguntar otra vez", async () => {
    const api = twiceApi();
    openApp(PAGE);
    await answer(QUESTION, "9820");
    await tap("Sí, borrar uno");

    await tap("Borrar gasto");

    expect(await screen.findByText("Cuadra al centavo")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(api.bodies("delete")).toEqual([TWIN.id]);
  });

  test("borrarlo se puede deshacer", async () => {
    twiceApi();
    openApp(PAGE);
    await answer(QUESTION, "9820");
    await tap("Sí, borrar uno");
    await tap("Borrar gasto");

    await tap("Deshacer");

    expect(await screen.findByText(/^Cuadraba con \$9,820\.00/)).toBeTruthy();
  });

  test("si no se borra, el aviso ofrece reintentar", async () => {
    const api = twiceApi();
    api.failNext("delete", () => fail(503));
    openApp(PAGE);
    await answer(QUESTION, "9820");
    await tap("Sí, borrar uno");
    await tap("Borrar gasto");
    await screen.findByText("No se borró «Taxi».");

    await tap("Reintentar");

    expect(await screen.findByText("Cuadra al centavo")).toBeTruthy();
  });
});

test("un movimiento de otra cuenta se cambia al confirmarlo", async () => {
  const elsewhere = { ...LUNCH, accountId: CASH.id };
  const api = closingApi({
    accounts: [NOMINA, CASH],
    movements: [elsewhere],
    hints: { [NOMINA.id]: [otherAccountHint(elsewhere, NOMINA.id)] },
  });
  openApp(PAGE);
  await answer(QUESTION, "9909.50");
  await screen.findByText("¿Pagaste «Comida corrida» con «Nómina»?");
  const sentBefore = api.bodies("edit");

  await tap("Sí, cambiar a «Nómina»");

  expect(await screen.findByText("Cuadra al centavo")).toBeTruthy();
  expect(sentBefore).toEqual([]);
  expect(api.bodies("edit")).toMatchObject([{ accountId: NOMINA.id }]);
});

describe("«No es ese»", () => {
  const openTwoHints = async () => {
    closingApi({
      accounts: [NOMINA],
      movements: [LUNCH, TAXI],
      hints: { [NOMINA.id]: [inTransitHint(LUNCH), inTransitHint(TAXI)] },
    });
    openApp(PAGE);
    await answer(QUESTION, "9000");
    await screen.findByText("¿«Comida corrida» aún no aparece en «Nómina»?");
  };

  test("pasa a la siguiente pista", async () => {
    await openTwoHints();

    await tap("No es ese");

    expect(await screen.findByText("¿«Taxi» aún no aparece en «Nómina»?")).toBeTruthy();
  });

  test("después de la última deja solo la lista", async () => {
    await openTwoHints();
    await tap("No es ese");

    await tap("No es ese");

    expect(screen.queryByRole("region", { name: "Una pista" })).toBeNull();
    expect(await button(/^Comida corrida/)).toBeTruthy();
  });
});

describe("si no se pudieron buscar las pistas", () => {
  const openWithoutHints = () => {
    const api = closingApi({
      accounts: [NOMINA],
      movements: [LUNCH],
      answers: { [NOMINA.id]: answered(1_000_000) },
      hints: { [NOMINA.id]: [inTransitHint(LUNCH)] },
    });
    api.failNext("check", () => fail());
    openApp(PAGE);
  };

  test("lo dice", async () => {
    openWithoutHints();

    expect(await screen.findByText("No se pudo buscar qué puede ser.")).toBeTruthy();
  });

  test("se puede reintentar", async () => {
    openWithoutHints();

    await tap("Reintentar");

    expect(await screen.findByText("¿«Comida corrida» aún no aparece en «Nómina»?")).toBeTruthy();
  });
});

describe("un rendimiento", () => {
  const yieldApi = (categoryId: string | null) =>
    closingApi({
      accounts: [NOMINA],
      hints: { [NOMINA.id]: [yieldHint({ cents: 7_512, accountId: NOMINA.id, categoryId })] },
    });

  test("al reintentar uno que quedó sin respuesta lo manda con el mismo id", async () => {
    const api = yieldApi(INCOME_CATEGORY);
    api.failNext("create", () => fail(503));
    openApp(PAGE);
    await answer(QUESTION, "10075.12");
    await tap("Registrar rendimiento de $75.12");

    await tap("Reintentar");
    const balanced = await screen.findByText("Cuadra al centavo");

    const [first, second] = api.bodies("create");
    expect(balanced).toBeTruthy();
    expect(second?.id).toBe(first?.id);
  });

  test("sin categoría la pregunta antes de registrarse", async () => {
    const api = yieldApi(null);
    openApp(PAGE);
    await answer(QUESTION, "10075.12");
    await tap("Registrar rendimiento de $75.12");

    await tap("Rendimientos");

    expect(await screen.findByText("Cuadra al centavo")).toBeTruthy();
    expect(api.bodies("create")).toMatchObject([{ type: "income", categoryId: INCOME_CATEGORY }]);
  });
});
