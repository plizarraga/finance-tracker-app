import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  addDays,
  type Card,
  type CardStatement,
  type Closing,
  captureStatementSchema,
  createMovementSchema,
  type Movement,
  movePurchasesSchema,
  setCreditLimitSchema,
} from "contract";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import {
  makeAccount,
  makeCategory,
  makeMovement,
} from "@/features/movements/test/movement.factory";
import { openApp } from "@/test/open-app";
import { fail, stubApi } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import { makeCaptured, makeCard, makePurchase, makeStatement } from "./test/card.factory.ts";

vi.mock("virtual:pwa-register/react", () => ({
  useRegisterSW: () => ({ needRefresh: [false, () => {}], updateServiceWorker: () => {} }),
}));

const TODAY = "2026-12-22";
const CARD = testId(101);
const CHECKING = testId(102);
const CASH = testId(103);
const PAGE = `/cuentas/tarjetas/${CARD}`;
const TAXI = makePurchase(1, { name: "Taxi", cents: 18_000, date: "2026-12-12" });
const LUNCH = makePurchase(2, { name: "Comida corrida", cents: 9_050 });
const LESS = makeStatement({
  captured: makeCaptured(433_900, {
    differenceCents: -18_000,
    candidates: [LUNCH, TAXI],
    suggestedIds: [TAXI.id],
  }),
});
const BALANCED = makeStatement({
  askedCents: 433_900,
  remainingCents: 433_900,
  captured: makeCaptured(433_900),
});

let card: Card;
let closings: Pick<Closing, "month" | "closedAt">[];
let transfers: Movement[];
let sent: { route: string; body: unknown }[];
let isDown: boolean;
let requests: string[];
/** Lo que responde capturar o mover, además de quedar como el corte de la tarjeta. */
let after: CardStatement;
let failNext: Response | "offline" | undefined;

function write(route: string, body: unknown, response: () => unknown) {
  sent.push({ route, body });
  const failure = failNext;
  failNext = undefined;
  if (failure === "offline") throw new TypeError("Failed to fetch");
  return failure ?? response();
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T12:00:00`) });
  card = makeCard();
  closings = [];
  isDown = false;
  transfers = [];
  sent = [];
  after = BALANCED;
  failNext = undefined;
  const saveStatement = () => {
    card = { ...card, currentStatement: after };
    return after;
  };
  requests = stubApi({
    "/session": () => ({ user: { name: "Prueba", email: "prueba@example.com" } }),
    "/accounts": () => ({
      accounts: [
        makeAccount(CARD, "Azul", { kind: "credit", statementDay: card.statementDay }),
        makeAccount(CHECKING, "Nómina"),
        makeAccount(CASH, "Efectivo"),
      ],
    }),
    "/categories": () => ({ categories: [makeCategory(testId(201), "Comida")] }),
    "/closings": () => ({ closings }),
    "/movements": ({ type }) => ({
      movements: type === "transfer" ? transfers : [],
      nextCursor: null,
    }),
    "/movements/totals": () => ({ totals: [] }),
    "/cards/:id": () => (isDown ? fail() : card),
    [`PUT /cards/:id/statements/2026-12-12`]: (_, body) =>
      write("capture", captureStatementSchema.parse(body), saveStatement),
    "POST /cards/:id/statements/2026-12-12/purchases": (_, body) =>
      write("move", movePurchasesSchema.parse(body), saveStatement),
    [`PUT /cards/:id/limits/${TODAY}`]: (_, body) =>
      write("limit", setCreditLimitSchema.parse(body), () => ({ limits: [] })),
    "POST /movements": (_, body) =>
      write("movement", createMovementSchema.parse(body), () => ({ movement: body })),
    "DELETE /movements/:id": (_, __, id) => write("delete", id, () => undefined),
  });
});
afterEach(() => void vi.useRealTimers());

const button = (name: string | RegExp) => screen.findByRole("button", { name });
const link = (name: string | RegExp) => screen.findByRole("link", { name });
const tap = async (name: string | RegExp) => userEvent.click(await button(name));
const follow = async (name: string | RegExp) => userEvent.click(await link(name));
const title = (name: string) => screen.findByRole("heading", { level: 1, name });
const type = async (keys: string) => {
  for (const key of keys) await tap(key);
};
const bodies = (route: string) => sent.filter((one) => one.route === route).map(({ body }) => body);

describe("la tarjeta", () => {
  test("sin comparar enseña lo registrado hasta el corte y lo demás que se debe", async () => {
    openApp(PAGE);
    await title("Azul");
    await screen.findByText("Es lo que registraste hasta el corte del 12 de diciembre");
    expect(screen.getByText("$4,519.00")).toBeTruthy();
    await link("Comparar con Azul");
    expect(screen.getByText("Compras después del corte").parentElement?.textContent).toContain(
      "$3,911.00",
    );
    expect(screen.getByText("Debes en total").parentElement?.textContent).toContain("$8,430.00");
    expect((await link(/Disponible de \$50,000/)).textContent).toContain("$41,570.00");
  });

  test("sin día de corte dice lo que se debe y lleva a capturarlo", async () => {
    card = makeCard({ statementDay: null, currentStatement: null, nextStatement: null });
    openApp(PAGE);
    await screen.findByText("Es lo que debes hoy");
    await follow("Capturar el día de corte");
    await screen.findByLabelText("Día de corte");
  });

  test("sin límite lleva a capturarlo", async () => {
    card = makeCard({ limitCents: null, limits: [], availableCents: null });
    openApp(PAGE);
    await follow(/Captura tu límite/);
    await title("¿Cuál es tu límite?");
  });

  test("cuadrada dice hasta cuándo pagar, y con un pago parcial, cuánto se lleva", async () => {
    card = makeCard({
      currentStatement: { ...BALANCED, paidCents: 33_900, remainingCents: 400_000 },
    });
    openApp(PAGE);
    await button("Volver");
    expect((await screen.findByText("$4,000.00")).nextElementSibling?.textContent).toMatch(
      /31 de diciembre/,
    );
    expect(screen.getByText("Ya pagaste").parentElement?.textContent).toContain("$339.00");
    await link("Ya la pagué");
  });

  test.each([
    ["pagada", { paidCents: 433_900 }, "Ya pagaste el corte del 12 de diciembre"],
    [
      "pagada de más",
      { paidCents: 438_900, overpaidCents: 5_000 },
      "Pagaste $50.00 de más. Cuentan para el siguiente corte.",
    ],
    [
      "en ceros",
      { askedCents: 0, captured: makeCaptured(0) },
      "No hay nada que pagar del corte del 12 de diciembre",
    ],
  ])("%s no pide pagar", async (_, change, text) => {
    card = makeCard({ currentStatement: { ...BALANCED, remainingCents: 0, ...change } });
    openApp(PAGE);
    await screen.findByText(text);
    expect(screen.getAllByText("$0.00").length).toBeGreaterThan(0);
    expect(screen.queryByRole("link", { name: "Ya la pagué" })).toBeNull();
  });

  test("con el mes cerrado se ve pero no se cambia, y dice por qué; pagarla sí se puede", async () => {
    closings = [{ month: "2026-12", closedAt: 1 }];
    card = makeCard({ currentStatement: { ...BALANCED, movedPurchases: [TAXI] } });
    openApp(PAGE);
    await screen.findByText("Diciembre ya está cerrado: este corte ya no se cambia.");
    expect(screen.getByText("Taxi")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Regresar/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /Lo que pide el banco/ })).toBeNull();
    await link("Ya la pagué");
  });

  test("una compra pasada se regresa a su corte, y se puede deshacer", async () => {
    card = makeCard({ currentStatement: { ...BALANCED, movedPurchases: [TAXI] } });
    after = LESS;
    openApp(PAGE);
    await tap("Regresar Taxi a este corte");
    await screen.findByText("Taxi volvió a este corte");
    expect(bodies("move")).toEqual([{ movementIds: [TAXI.id], to: "own" }]);
    await screen.findByText(/Pide \$180.00 menos/);
    await tap("Deshacer");
    await waitFor(() => expect(bodies("move")).toHaveLength(2));
    expect(bodies("move")[1]).toEqual({ movementIds: [TAXI.id], to: "next" });
  });

  test("si no carga lo dice y deja reintentar", async () => {
    isDown = true;
    openApp(PAGE);
    await screen.findByRole("alert");
    isDown = false;
    await tap("Reintentar");
    await link("Comparar con Azul");
  });

  test("una que no existe o no es de crédito lo dice", async () => {
    openApp(`/cuentas/tarjetas/${CASH}`);
    await screen.findByText("Esta tarjeta no existe");
  });
});

describe("comparar con el banco", () => {
  const open = async () => {
    const router = openApp(PAGE);
    await follow("Comparar con Azul");
    await title("¿Cuánto te pide Azul?");
    return router;
  };

  test("si cuadra, vuelve a la tarjeta con lo que falta por pagar", async () => {
    const router = await open();
    await screen.findByText(
      "«Pago para no generar intereses» en tu estado de cuenta del 12 de diciembre",
    );
    await type("4339");
    await tap("Guardar");
    await link("Ya la pagué");
    expect(router.state.location.pathname).toBe(PAGE);
    expect(bodies("capture")).toEqual([
      { today: TODAY, bankCents: 433_900, dueDate: "2026-12-31" },
    ]);
  });

  test("sin monto no guarda; en cero sí", async () => {
    await open();
    await tap("Guardar");
    expect(sent).toEqual([]);
    fireEvent.keyDown(window, { key: "0" });
    await tap("Guardar");
    await waitFor(() => expect(bodies("capture")).toHaveLength(1));
  });

  test("la fecha límite se cambia, pero no a una anterior al corte", async () => {
    await open();
    await tap(/Paga antes del 31 dic/);
    const date = await screen.findByLabelText("Fecha límite");
    fireEvent.change(date, { target: { value: "2026-12-01" } });
    await tap("Listo");
    expect((await screen.findByRole("alert")).textContent).toContain("12 de diciembre");
    fireEvent.change(date, { target: { value: "2027-01-02" } });
    await tap("Listo");
    await type("5");
    await tap("Guardar");
    await waitFor(() => expect(bodies("capture")).toHaveLength(1));
    expect(bodies("capture")).toEqual([expect.objectContaining({ dueDate: "2027-01-02" })]);
  });

  test("sin red conserva lo tecleado y se puede repetir", async () => {
    await open();
    await type("4339");
    failNext = "offline";
    await tap("Guardar");
    expect((await screen.findByRole("alert")).textContent).toContain("No hay conexión");
    expect(screen.getByLabelText("Monto").textContent).toBe("$4,339");
    await tap("Guardar");
    await link("Ya la pagué");
  });

  test("lo capturado se corrige desde la tarjeta", async () => {
    card = makeCard({ currentStatement: BALANCED });
    openApp(PAGE);
    await follow(/Lo que pide el banco/);
    expect((await screen.findByLabelText("Monto")).textContent).toBe("$4,339");
  });

  test("con saldo a favor en el corte, el monto se guarda a favor", async () => {
    card = makeCard({ currentStatement: makeStatement({ askedCents: -5_000, remainingCents: 0 }) });
    await open();
    expect((await button("Es saldo a mi favor")).getAttribute("aria-pressed")).toBe("true");
    await type("50");
    await tap("Guardar");
    await waitFor(() => expect(bodies("capture")).toHaveLength(1));
    expect(bodies("capture")).toEqual([expect.objectContaining({ bankCents: -5_000 })]);
  });
});

describe("compras en proceso", () => {
  test("si el banco pide menos propone cuáles, y solo se pasan cuando cuadra", async () => {
    after = LESS;
    const router = openApp(PAGE);
    await follow("Comparar con Azul");
    await type("4339");
    await tap("Guardar");
    await title("Azul pide $180.00 menos");
    expect(screen.getByText(/se paga en enero/)).toBeTruthy();
    const taxi = await button(/Taxi/);
    expect(taxi.getAttribute("aria-pressed")).toBe("true");
    await screen.findByText("Con esto cuadra al centavo");

    await tap(/Comida corrida/);
    await screen.findByText("Te pasas por $90.50");
    await tap(/Taxi/);
    await screen.findByText("Faltan $89.50");
    await tap("Pasar al siguiente corte");
    expect(bodies("move")).toEqual([]);

    await tap(/Comida corrida/);
    await tap(/Taxi/);
    after = BALANCED;
    await tap("Pasar al siguiente corte");
    await link("Ya la pagué");
    expect(router.state.location.pathname).toBe(PAGE);
    expect(bodies("move")).toEqual([{ movementIds: [TAXI.id], to: "next" }]);
  });

  test("«No es ninguna» vuelve con la diferencia a la vista y no mueve nada", async () => {
    card = makeCard({ currentStatement: LESS });
    openApp(PAGE);
    await follow("Buscar la compra en proceso");
    await tap("No es ninguna");
    await screen.findByText(
      "Pide $180.00 menos de lo que registraste hasta el corte del 12 de diciembre",
    );
    expect(sent).toEqual([]);
  });

  test("si no hay candidatas no manda a buscarlas", async () => {
    card = makeCard({
      currentStatement: makeStatement({
        captured: makeCaptured(433_900, { differenceCents: -18_000 }),
      }),
    });
    openApp(PAGE);
    await screen.findByText(/No hay compras cerca del corte/);
    expect(screen.queryByRole("link", { name: "Buscar la compra en proceso" })).toBeNull();
  });
});

test("si el banco pide más, abre Otro con la diferencia y avisa si la fecha cae después del corte", async () => {
  card = makeCard({
    currentStatement: makeStatement({
      captured: makeCaptured(461_900, { differenceCents: 10_000 }),
    }),
  });
  const router = openApp(PAGE);
  await screen.findByText(/Pide \$100.00 más/);
  await follow("Agregar la que falta");
  await button(/Azul/);
  expect(screen.getByLabelText("Monto").textContent).toBe("$100");
  await screen.findByText(/El corte fue el 12 de diciembre/);
  await tap("Categoría");
  await tap("Comida");
  await tap("Guardar");
  await screen.findByText("Comida, $100 guardado");
  expect(router.state.location.pathname).toBe(PAGE);
});

describe("ya la pagué", () => {
  beforeEach(() => {
    card = makeCard({ currentStatement: BALANCED });
  });
  const open = async () => {
    openApp(PAGE);
    await follow("Ya la pagué");
    await title("¿Cuánto pagaste?");
  };

  test("propone la cuenta del pago anterior y registra la transferencia, que se puede deshacer", async () => {
    transfers = [
      makeMovement({ type: "transfer", accountId: CARD, toAccountId: CHECKING }),
      makeMovement({ type: "transfer", accountId: CASH, toAccountId: CARD }),
    ];
    await open();
    await button(/Efectivo/);
    await tap("Guardar");
    await screen.findByText("Pago de Azul, $4,339 guardado");
    expect(bodies("movement")).toEqual([
      {
        id: expect.any(String),
        type: "transfer",
        accountId: CASH,
        toAccountId: CARD,
        cents: 433_900,
        date: TODAY,
        name: "",
        note: "",
      },
    ]);
    await tap("Deshacer");
    await waitFor(() => expect(bodies("delete")).toHaveLength(1));
  });

  test("sin un pago anterior hay que elegir de dónde sale; monto y fecha se cambian", async () => {
    await open();
    await tap("Elige de dónde sale");
    const sheet = await screen.findByRole("dialog", { name: "¿De dónde sale?" });
    expect(within(sheet).queryByRole("button", { name: "Azul" })).toBeNull();
    await userEvent.click(within(sheet).getByRole("button", { name: "Nómina" }));
    await type("50");
    await tap(/Hoy$/);
    await tap("Ayer");
    await tap("Guardar");
    await screen.findByText("Pago de Azul, $50 guardado");
    expect(bodies("movement")).toEqual([
      expect.objectContaining({ cents: 5_000, accountId: CHECKING, date: addDays(TODAY, -1) }),
    ]);
  });

  test("dos toques son uno, y reintentar sin red manda el mismo id", async () => {
    transfers = [makeMovement({ type: "transfer", accountId: CASH, toAccountId: CARD })];
    await open();
    await button(/Efectivo/);
    failNext = "offline";
    const save = await button("Guardar");
    save.click();
    save.click();
    await tap("Reintentar");
    await screen.findByText("Pago de Azul, $4,339 guardado");
    expect(bodies("movement")).toHaveLength(2);
    expect(bodies("movement")[1]).toEqual(bodies("movement")[0]);
  });

  test("si la API lo rechaza se ve su mensaje", async () => {
    transfers = [makeMovement({ type: "transfer", accountId: CASH, toAccountId: CARD })];
    await open();
    await button(/Efectivo/);
    failNext = fail(422, "Diciembre ya está cerrado.", "month_closed");
    await tap("Guardar");
    expect((await screen.findByRole("alert")).textContent).toBe("Diciembre ya está cerrado.");
  });
});

test("el límite nuevo se guarda con la fecha de hoy y se piden otra vez los saldos", async () => {
  openApp(PAGE);
  await follow(/Disponible de/);
  await title("¿Cuál es tu nuevo límite?");
  await screen.findByText("Hoy es de $50,000.00");
  await type("60000");
  requests.length = 0;
  await tap("Guardar");
  await title("Azul");
  expect(bodies("limit")).toEqual([{ cents: 6_000_000 }]);
  await waitFor(() => {
    expect(requests).toContain(`/cards/${CARD}?today=${TODAY}`);
    expect(requests).toContain("/accounts");
  });
});
