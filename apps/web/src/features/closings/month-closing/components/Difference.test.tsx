import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { HOLD_MS } from "@/core/notice/action-notice";
import { openApp } from "@/test/open-app";
import { fail } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import { closingApi, INCOME_CATEGORY } from "../../test/closing-api.ts";
import {
  answer,
  answered,
  button,
  CARD,
  CASH,
  endClosingDay,
  LUNCH,
  NOMINA,
  PAGE,
  pageOf,
  startClosingDay,
  tap,
  TAXI,
  TODAY,
} from "../../test/closing-page.ts";
import {
  duplicateHint,
  inTransitHint,
  otherAccountHint,
  yieldHint,
} from "../../test/closing.factory.ts";

vi.mock("virtual:pwa-register/react", () => ({
  useRegisterSW: () => ({ needRefresh: [false, () => {}], updateServiceWorker: () => {} }),
}));

beforeEach(startClosingDay);
afterEach(endClosingDay);

const QUESTION = "¿Cuánto hay hoy en Nómina?";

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
    await screen.findByText("No se borró Taxi.");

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
  await screen.findByText("¿Pagaste Comida corrida con Nómina?");
  const sentBefore = api.bodies("edit");

  await tap("Sí, cambiar a Nómina");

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
    await screen.findByText("¿Comida corrida todavía no aparece en Nómina?");
  };

  test("pasa a la siguiente pista", async () => {
    await openTwoHints();

    await tap("No es ese");

    expect(await screen.findByText("¿Taxi todavía no aparece en Nómina?")).toBeTruthy();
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

    expect(await screen.findByText("¿Comida corrida todavía no aparece en Nómina?")).toBeTruthy();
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

    expect(await screen.findByText("Cuadra al centavo")).toBeTruthy();
    const [first, second] = api.bodies("create");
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

describe("«Agregar el que falta»", () => {
  test("abre Otro con lo que falta y al guardar vuelve a la cuenta ya cuadrada", async () => {
    const api = closingApi({ accounts: [NOMINA, CASH] });
    const router = openApp(pageOf(CASH.id));
    await answer("¿Cuánto efectivo tienes hoy?", "380");

    await tap("Agregar el que falta");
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

    await tap("Agregar el que falta");

    expect(await screen.findByText("Si fue en diciembre, cambia la fecha.")).toBeTruthy();
  });

  test("en la tarjeta con más disponible es un pago hacia ella", async () => {
    closingApi({ accounts: [NOMINA, CARD], movements: [{ ...LUNCH, accountId: CARD.id }] });
    openApp(pageOf(CARD.id));
    await answer("¿Cuánto crédito disponible tienes hoy en Azul?", "50000");

    await tap("Agregar el que falta");

    expect(await button("A Azul")).toBeTruthy();
    const amount = await screen.findByRole("status", { name: "Monto" });
    expect(amount.textContent).toBe("$90.50");
  });
});

describe("un ajuste", () => {
  const openAdjustment = async () => {
    const api = closingApi({ accounts: [NOMINA] });
    openApp(PAGE);
    await answer(QUESTION, "9990");
    await tap("No lo encuentro: registrar un ajuste de $10.00");
    return api;
  };

  test("se confirma y queda con nombre", async () => {
    const api = await openAdjustment();
    const sentBefore = api.bodies("create");

    await tap("Registrar ajuste");

    expect(await screen.findByText("Cuadra al centavo")).toBeTruthy();
    expect(sentBefore).toEqual([]);
    expect(api.bodies("create")).toMatchObject([
      {
        type: "adjustment",
        cents: -1_000,
        date: "2026-12-31",
        name: "Ajuste del cierre de diciembre",
      },
    ]);
  });

  test("se puede deshacer", async () => {
    await openAdjustment();
    await tap("Registrar ajuste");

    await tap("Deshacer");

    expect(await screen.findByText(/^Cuadraba con \$9,990\.00/)).toBeTruthy();
  });

  test("si no se registra, lo dice la hoja", async () => {
    const api = await openAdjustment();
    api.failNext("create", () => fail(503, "El servidor no respondió."));

    await tap("Registrar ajuste");

    const alert = await within(await screen.findByRole("dialog")).findByRole("alert");
    expect(alert.textContent).toBe("El servidor no respondió.");
  });

  test("repetirlo tras un fallo manda el mismo id", async () => {
    vi.useFakeTimers({
      toFake: ["Date", "setTimeout", "clearTimeout"],
      shouldAdvanceTime: true,
      now: new Date(`${TODAY}T12:00:00`),
    });
    const api = await openAdjustment();
    api.failNext("create", () => fail(503));
    await tap("Registrar ajuste");
    await screen.findByRole("alert");
    // Hasta entonces, tocar otra vez es el segundo toque de un doble toque.
    await vi.advanceTimersByTimeAsync(HOLD_MS);

    await tap("Registrar ajuste");

    await waitFor(() => expect(api.bodies("create")).toHaveLength(2));
    const [first, second] = api.bodies("create");
    expect(second?.id).toBe(first?.id);
  });
});
