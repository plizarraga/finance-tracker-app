import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import type { Movement } from "contract";
import { openApp } from "@/test/open-app";
import { fail } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import { closingApi } from "../../test/closing-api.ts";
import {
  answer,
  answered,
  button,
  endClosingDay,
  LUNCH,
  NOMINA,
  PAGE,
  pageOf,
  reconciled,
  startClosingDay,
  tap,
  TAXI,
} from "../../test/closing-page.ts";
import { appearedHint, inTransitHint } from "../../test/closing.factory.ts";

vi.mock("virtual:pwa-register/react", () => ({
  useRegisterSW: () => ({ needRefresh: [false, () => {}], updateServiceWorker: () => {} }),
}));

beforeEach(startClosingDay);
afterEach(endClosingDay);

const QUESTION = "¿Cuánto hay hoy en Nómina?";
const pendings = () => screen.findByRole("region", { name: "Aún no aparecen en tu banco" });
const hint = () => screen.findByRole("region", { name: "Una pista" });

describe("con un movimiento que el banco aún no muestra", () => {
  const openUnseen = () => {
    closingApi({
      accounts: [NOMINA],
      movements: [LUNCH],
      hints: { [NOMINA.id]: [inTransitHint(LUNCH)] },
    });
    openApp(PAGE);
  };

  test("al apartarlo deja de contar", async () => {
    openUnseen();
    await answer(QUESTION, "10000");

    await tap("Todavía no aparece");

    expect(await screen.findByText("Cuadra al centavo")).toBeTruthy();
    expect((await pendings()).textContent).toContain("Comida corrida");
  });

  test("cuando aparece vuelve a contar", async () => {
    openUnseen();
    await answer(QUESTION, "10000");
    await tap("Todavía no aparece");

    await tap("Ya aparece: Comida corrida");

    expect(await screen.findByText("Hay $90.50 más de lo registrado")).toBeTruthy();
  });
});

describe("lo que sigue pendiente del cierre anterior", () => {
  /** Sin respuesta en este mes: lo apartado viene del anterior. */
  const openInherited = () => {
    const api = closingApi({
      accounts: [NOMINA],
      movements: [LUNCH],
      answers: { [NOMINA.id]: { pendingIds: [LUNCH.id] } },
    });
    openApp(PAGE);
    return api;
  };

  test("se ve antes de responder y no cuenta al comparar", async () => {
    const api = openInherited();
    const shownBefore = await button("Ya aparece: Comida corrida");

    await answer(QUESTION, "10000");

    expect(await screen.findByText("Cuadra al centavo")).toBeTruthy();
    expect(shownBefore).toBeTruthy();
    expect(api.bodies("check")).toMatchObject([{ pendingIds: [LUNCH.id] }]);
  });

  test("si ya apareció se dice antes de responder, y eso todavía no manda nada", async () => {
    const api = openInherited();

    await tap("Ya aparece: Comida corrida");
    await screen.findByText("Comida corrida ya cuenta");

    expect(screen.queryByRole("region", { name: "Aún no aparecen en tu banco" })).toBeNull();
    expect(api.bodies("check")).toEqual([]);
  });

  test("lo que ya apareció cuenta al responder", async () => {
    const api = openInherited();
    await tap("Ya aparece: Comida corrida");

    await answer(QUESTION, "9909.50");

    expect(await screen.findByText("Cuadra al centavo")).toBeTruthy();
    expect(api.bodies("check")).toMatchObject([{ pendingIds: [] }]);
  });

  test("deshacerlo antes de responder lo deja pendiente", async () => {
    openInherited();
    await tap("Ya aparece: Comida corrida");

    await tap("Deshacer");

    expect((await pendings()).textContent).toContain("Comida corrida");
  });

  test("deshacerlo después de responder también", async () => {
    const api = openInherited();
    await tap("Ya aparece: Comida corrida");
    await answer(QUESTION, "9909.50");
    await screen.findByText("Cuadra al centavo");

    await tap("Deshacer");

    expect(await screen.findByText("Faltan $90.50 por registrar")).toBeTruthy();
    expect(api.bodies("check").at(-1)).toMatchObject({ pendingIds: [LUNCH.id] });
  });
});

describe("si el banco ya cobró un pendiente", () => {
  const openAppeared = async () => {
    const api = closingApi({
      accounts: [NOMINA],
      movements: [LUNCH],
      answers: { [NOMINA.id]: { pendingIds: [LUNCH.id] } },
      hints: { [NOMINA.id]: [appearedHint(LUNCH)] },
    });
    openApp(PAGE);
    await answer(QUESTION, "9909.50");
    await hint();
    return api;
  };

  test("pregunta si ya aparece, sin afirmar que falta registrar algo", async () => {
    await openAppeared();

    expect((await hint()).textContent).toContain("¿Comida corrida ya aparece en Nómina?");
    expect(screen.getByText("No cuadra por $90.50")).toBeTruthy();
    expect(screen.queryByText(/por registrar/)).toBeNull();
  });

  test("al decir que sí, vuelve a contar y cuadra sin registrar nada", async () => {
    const api = await openAppeared();

    await tap("Sí, ya aparece");

    expect(await screen.findByText("Cuadra al centavo")).toBeTruthy();
    expect(api.bodies("check").at(-1)).toMatchObject({ pendingIds: [] });
    expect(api.bodies("create")).toEqual([]);
  });

  test("al decir que no es ese, dice lo que falta", async () => {
    await openAppeared();

    await tap("No es ese");

    expect(await screen.findByText("Faltan $90.50 por registrar")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Una pista" })).toBeNull();
  });
});

test.each([
  ["un gasto resta", { type: "expense" }, "−$90.50"],
  ["un ingreso suma", { type: "income" }, "+$90.50"],
  [
    "una transferencia no lleva signo",
    { type: "transfer", categoryId: null, toAccountId: testId(102) },
    "$90.50",
  ],
] satisfies [string, Partial<Movement>, string][])(
  "de un pendiente dice la fecha y el monto: %s",
  async (_, change, amount) => {
    const old = { ...LUNCH, ...change, date: "2026-09-15" };
    closingApi({
      accounts: [NOMINA],
      movements: [old],
      answers: { [NOMINA.id]: { pendingIds: [old.id] } },
    });

    openApp(PAGE);
    await button("Ya aparece: Comida corrida");

    const row = within(await pendings()).getByRole("listitem");
    expect(within(row).getByText(amount, { exact: true })).toBeTruthy();
    expect(row.textContent).toContain("15 de septiembre de 2026");
  },
);

test("un pendiente viejo no se pierde cuando se borra otro", async () => {
  const deleted = testId(9);
  const api = closingApi({
    accounts: [NOMINA],
    movements: [LUNCH],
    answers: { [NOMINA.id]: { ...answered(900_000), pendingIds: [LUNCH.id, deleted] } },
  });
  openApp(PAGE);

  await answer(QUESTION, "10000");

  expect(await screen.findByText("Cuadra al centavo")).toBeTruthy();
  expect(api.bodies("check").at(-1)).toMatchObject({ pendingIds: [LUNCH.id] });
});

describe("si no se pudo saber cuáles son los pendientes", () => {
  const openUnknown = () => {
    const api = closingApi({
      accounts: [NOMINA],
      movements: [LUNCH, TAXI],
      answers: { [NOMINA.id]: { ...reconciled(982_000), pendingIds: [LUNCH.id] } },
    });
    api.failNext("movements", () => fail());
    openApp(pageOf(NOMINA.id));
  };

  test("lo dice, y no que ya no estén en la cuenta", async () => {
    openUnknown();

    expect(await screen.findByText("No se pudo cargar cuáles son.")).toBeTruthy();
    expect((await pendings()).textContent).toContain("Sin sus datos");
  });

  test("se puede reintentar", async () => {
    openUnknown();

    await tap("Reintentar");

    expect(await button("Ya aparece: Comida corrida")).toBeTruthy();
  });
});
