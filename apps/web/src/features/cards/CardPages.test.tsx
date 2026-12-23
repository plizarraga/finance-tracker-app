import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  addDays,
  type Card,
  type CardStatement,
  captureStatementSchema,
  createMovementSchema,
  type Movement,
  movePurchasesSchema,
  setCreditLimitSchema,
} from "contract";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { buildAccount } from "@/features/accounts/test/account.factory";
import { buildCategory } from "@/features/categories/test/category.factory";
import { buildMovement } from "@/features/movements/test/movement.factory";
import { openApp } from "@/test/open-app";
import { signedInApi } from "@/test/signed-in-api";
import { fail, stubApi } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import { buildCaptured, buildCard, buildPurchase, buildStatement } from "./test/card.factory.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

const TODAY = "2026-12-22";
const CARD = testId(101);
const CHECKING = testId(102);
const CASH = testId(103);
const PAGE = `/cuentas/tarjetas/${CARD}`;
const TAXI = buildPurchase({ id: testId(1), name: "Taxi", cents: 18_000, date: "2026-12-12" });
const LUNCH = buildPurchase({ id: testId(2), name: "Comida corrida", cents: 9_050 });
const LESS = buildStatement({
  remainingCents: 433_900,
  captured: buildCaptured({
    bankCents: 433_900,
    differenceCents: -18_000,
    candidates: [LUNCH, TAXI],
    suggestedIds: [TAXI.id],
  }),
});
const BALANCED = buildStatement({
  askedCents: 433_900,
  remainingCents: 433_900,
  captured: buildCaptured({ bankCents: 433_900 }),
});

let card: Card;
let transfers: Movement[];
let sent: { route: string; body: unknown }[];
let isDown: boolean;
let requests: string[];
/** Lo que se espera antes de responder la tarjeta, o un alta. */
let beforeCard: () => Promise<void> | undefined;
let beforeMovement: () => Promise<void> | undefined;
let cardAnswers: number;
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
  card = buildCard();
  isDown = false;
  beforeCard = () => undefined;
  beforeMovement = () => undefined;
  cardAnswers = 0;
  transfers = [];
  sent = [];
  after = BALANCED;
  failNext = undefined;
  const saveStatement = () => {
    card = { ...card, currentStatement: after };
    return after;
  };
  requests = stubApi({
    ...signedInApi({
      accounts: () => [
        buildAccount({ id: CARD, name: "Azul", kind: "credit", statementDay: card.statementDay }),
        buildAccount({ id: CHECKING, name: "Nómina" }),
        buildAccount({ id: CASH, name: "Efectivo" }),
      ],
      categories: () => [buildCategory({ id: testId(201), name: "Comida" })],
    }),
    "/movements": ({ type }) => ({
      movements: type === "transfer" ? transfers : [],
      nextCursor: null,
    }),
    "/movements/totals": () => ({ totals: [] }),
    "/cards/:id": async () => {
      await beforeCard();
      cardAnswers += 1;
      return isDown ? fail() : card;
    },
    [`PUT /cards/:id/statements/2026-12-12`]: (_, body) =>
      write("capture", captureStatementSchema.parse(body), saveStatement),
    "POST /cards/:id/statements/2026-12-12/purchases": (_, body) =>
      write("move", movePurchasesSchema.parse(body), saveStatement),
    [`PUT /cards/:id/limits/${TODAY}`]: (_, body) =>
      write("limit", setCreditLimitSchema.parse(body), () => ({ limits: [] })),
    "POST /movements": async (_, body) => {
      await beforeMovement();
      return write("movement", createMovementSchema.parse(body), () => ({ movement: body }));
    },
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
/** El error se lee al llegar a su campo, y una sola vez en la pantalla. */
const fieldError = async (name: RegExp, message: string) => {
  await screen.findByRole("button", { name, description: message });
  expect(screen.getAllByRole("alert").map(({ textContent }) => textContent)).toEqual([message]);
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
    card = buildCard({ statementDay: null, currentStatement: null, nextStatement: null });
    openApp(PAGE);
    await screen.findByText("Es lo que debes hoy");
    await follow("Capturar el día de corte");
    await screen.findByLabelText("Día de corte");
  });

  test("sin límite lleva a capturarlo", async () => {
    card = buildCard({ limitCents: null, limits: [], availableCents: null });
    openApp(PAGE);
    await follow(/Captura tu límite/);
    await title("¿Cuál es tu límite?");
  });

  test("cuadrada dice hasta cuándo pagar, y con un pago parcial, cuánto se lleva", async () => {
    card = buildCard({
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
      { askedCents: 0, captured: buildCaptured({ bankCents: 0 }) },
      "No hay nada que pagar del corte del 12 de diciembre",
    ],
  ])("%s no pide pagar", async (_, change, text) => {
    card = buildCard({ currentStatement: { ...BALANCED, remainingCents: 0, ...change } });
    openApp(PAGE);
    await screen.findByText(text);
    expect(screen.getAllByText("$0.00").length).toBeGreaterThan(0);
    expect(screen.queryByRole("link", { name: "Ya la pagué" })).toBeNull();
  });

  test("si el primer corte todavía no llega, dice cuándo es y no hay qué comparar", async () => {
    card = buildCard({ currentStatement: null });
    openApp(PAGE);
    await screen.findByText("Es lo que debes hoy. El primer corte es el 12 de enero de 2027.");
    expect(screen.queryByRole("link", { name: /Comparar/ })).toBeNull();
  });

  test.each([
    [
      "de menos",
      { askedCents: 30_000, captured: buildCaptured({ bankCents: 0, differenceCents: -30_000 }) },
    ],
    [
      "a favor",
      { askedCents: 0, captured: buildCaptured({ bankCents: -5_000, differenceCents: -5_000 }) },
    ],
  ])("en $0 y sin pagos no dice que ya se pagó, aunque pida %s", async (_, change) => {
    card = buildCard({ currentStatement: buildStatement({ remainingCents: 0, ...change }) });
    openApp(PAGE);
    await screen.findByText("No hay nada que pagar del corte del 12 de diciembre");
    expect(screen.queryByText(/^Ya pagaste/)).toBeNull();
  });

  test("una compra pasada se regresa a su corte, y se puede deshacer", async () => {
    card = buildCard({ currentStatement: { ...BALANCED, movedPurchases: [TAXI] } });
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
    card = buildCard({ currentStatement: BALANCED });
    openApp(PAGE);
    await follow(/Lo que pide el banco/);
    expect((await screen.findByLabelText("Monto")).textContent).toBe("$4,339");
  });

  test("un corte a favor no se da por hecho: se marca, y el signo se ve junto al monto", async () => {
    card = buildCard({
      currentStatement: buildStatement({ askedCents: -5_000, remainingCents: 0 }),
    });
    await open();
    const toggle = await button("Es saldo a mi favor");
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    await type("50");
    expect(screen.getByLabelText("Monto").textContent).toBe("$50");
    await tap("Es saldo a mi favor");
    expect(screen.getByLabelText("Monto").textContent).toBe("−$50");
    await tap("Guardar");
    await waitFor(() => expect(bodies("capture")).toHaveLength(1));
    expect(bodies("capture")).toEqual([expect.objectContaining({ bankCents: -5_000 })]);
  });

  test.each([
    ["a favor", -5_000, "true", "−$50"],
    ["por pagar", 5_000, "false", "$50"],
  ])("al corregir uno guardado %s abre como quedó", async (_, bankCents, pressed, amount) => {
    card = buildCard({
      currentStatement: buildStatement({
        askedCents: -5_000,
        captured: buildCaptured({ bankCents }),
      }),
    });
    openApp(PAGE);
    await follow(/Lo que pide el banco/);
    expect((await button("Es saldo a mi favor")).getAttribute("aria-pressed")).toBe(pressed);
    expect(screen.getByLabelText("Monto").textContent).toBe(amount);
  });

  test("si la fecha límite no se acepta, el error sale junto a ella", async () => {
    await open();
    await type("4339");
    failNext = fail(422, "Es anterior al corte.", "due_date_before_statement");
    await tap("Guardar");
    await fieldError(/^Paga antes del/, "Es anterior al corte.");
    await tap("Guardar");
    await link("Ya la pagué");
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
    card = buildCard({ currentStatement: LESS });
    openApp(PAGE);
    await follow("Buscar la compra en proceso");
    await tap("No es ninguna");
    await screen.findByText(
      "Pide $180.00 menos de lo que registraste hasta el corte del 12 de diciembre",
    );
    expect(sent).toEqual([]);
  });

  test("si no hay candidatas no manda a buscarlas", async () => {
    card = buildCard({
      currentStatement: buildStatement({
        remainingCents: 433_900,
        captured: buildCaptured({ bankCents: 433_900, differenceCents: -18_000 }),
      }),
    });
    openApp(PAGE);
    await screen.findByText(/No hay compras cerca del corte/);
    expect(screen.queryByRole("link", { name: "Buscar la compra en proceso" })).toBeNull();
  });
});

test("si el banco pide más, abre Otro con la diferencia y avisa si la fecha cae después del corte", async () => {
  card = buildCard({
    currentStatement: buildStatement({
      remainingCents: 461_900,
      captured: buildCaptured({ bankCents: 461_900, differenceCents: 10_000 }),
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

test("si la que falta cae en un mes cerrado, el error se lee junto a la fecha y se corrige ahí", async () => {
  card = buildCard({
    currentStatement: buildStatement({
      captured: buildCaptured({ bankCents: 461_900, differenceCents: 10_000 }),
    }),
  });
  openApp(PAGE);
  await follow("Agregar la que falta");
  await tap("Categoría");
  await tap("Comida");
  failNext = fail(422, "Diciembre ya está cerrado.", "month_closed");
  await tap("Guardar");
  await fieldError(/Hoy$/, "Diciembre ya está cerrado.");
  await tap(/Hoy$/);
  await tap("Ayer");
  expect(screen.queryByRole("alert")).toBeNull();
  await tap("Guardar");
  await screen.findByText("Comida, $100 guardado");
});

describe("ya la pagué", () => {
  beforeEach(() => {
    card = buildCard({ currentStatement: BALANCED });
  });
  const open = async () => {
    openApp(PAGE);
    await follow("Ya la pagué");
    await title("¿Cuánto pagaste?");
  };

  test("propone la cuenta del pago anterior y registra la transferencia, que se puede deshacer", async () => {
    transfers = [
      buildMovement({ type: "transfer", accountId: CARD, toAccountId: CHECKING }),
      buildMovement({ type: "transfer", accountId: CASH, toAccountId: CARD }),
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
    transfers = [buildMovement({ type: "transfer", accountId: CASH, toAccountId: CARD })];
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

  test.each([
    ["month_closed", /^Fecha/],
    ["date_before_opening", /^Fecha/],
    ["account_archived", /^Sale de/],
  ])("si la API responde %s, el error sale junto a su campo", async (code, field) => {
    transfers = [buildMovement({ type: "transfer", accountId: CASH, toAccountId: CARD })];
    await open();
    await button(/Efectivo/);
    failNext = fail(422, "No se puede.", code);
    await tap("Guardar");
    await fieldError(field, "No se puede.");
    await tap("Guardar");
    await screen.findByText("Pago de Azul, $4,339 guardado");
  });
});

describe("mientras no se confirme cómo quedó la tarjeta", () => {
  /** Se resuelve cuando la prueba lo diga. */
  const later = () => {
    let release = () => {};
    const wait = new Promise<void>((resolve) => void (release = resolve));
    return { wait, release: () => release() };
  };
  const pay = async () => {
    transfers = [buildMovement({ type: "transfer", accountId: CASH, toAccountId: CARD })];
    const router = openApp(PAGE);
    await follow("Ya la pagué");
    await button(/Efectivo/);
    return router;
  };
  const PAID = { ...BALANCED, paidCents: 433_900, remainingCents: 0 };
  beforeEach(() => {
    card = buildCard({ currentStatement: BALANCED });
  });

  test("al pagar no se ofrece pagar otra vez hasta que se recarga", async () => {
    await pay();
    const { wait, release } = later();
    beforeCard = () => wait;
    await tap("Guardar");
    await title("Azul");
    expect((await button("Ya la pagué")).hasAttribute("disabled")).toBe(true);
    expect(screen.queryByRole("link", { name: "Ya la pagué" })).toBeNull();
    card = buildCard({ currentStatement: PAID });
    release();
    await screen.findByText("Ya pagaste el corte del 12 de diciembre");
  });

  test("si la recarga falla lo dice, no ofrece pagar y se puede reintentar", async () => {
    await pay();
    isDown = true;
    await tap("Guardar");
    await title("Azul");
    expect((await screen.findByRole("alert")).textContent).toContain("No se pudo actualizar");
    expect(screen.queryByRole("link", { name: "Ya la pagué" })).toBeNull();
    isDown = false;
    card = buildCard({ currentStatement: PAID });
    await tap("Reintentar");
    await screen.findByText("Ya pagaste el corte del 12 de diciembre");
    expect(screen.queryByText(/No se pudo actualizar/)).toBeNull();
  });

  test("salir con el pago a medias tampoco lo ofrece", async () => {
    await pay();
    const { wait, release } = later();
    beforeMovement = () => wait;
    await tap("Guardar");
    await tap("Cerrar");
    await title("Azul");
    expect((await button("Ya la pagué")).hasAttribute("disabled")).toBe(true);
    // La recarga al entrar a la tarjeta termina antes que el pago: sigue sin contarlo.
    await waitFor(() => expect(cardAnswers).toBeGreaterThan(2));
    expect(screen.queryByRole("link", { name: "Ya la pagué" })).toBeNull();
    card = buildCard({ currentStatement: PAID });
    release();
    await screen.findByText("Ya pagaste el corte del 12 de diciembre");
  });

  test("la pantalla de pago no propone un monto viejo, y con la recarga propone el nuevo", async () => {
    const router = await pay();
    isDown = true;
    await tap("Guardar");
    await screen.findByRole("alert");
    await router.navigate(`${PAGE}/pago`);
    await button("Reintentar");
    expect(screen.queryByLabelText("Monto")).toBeNull();
    isDown = false;
    card = buildCard({
      currentStatement: { ...BALANCED, paidCents: 400_000, remainingCents: 33_900 },
    });
    await tap("Reintentar");
    expect((await screen.findByLabelText("Monto")).textContent).toBe("$339");
  });

  test("agregar la que falta tampoco se ofrece dos veces por la misma diferencia", async () => {
    card = buildCard({
      currentStatement: buildStatement({
        captured: buildCaptured({ bankCents: 461_900, differenceCents: 10_000 }),
      }),
    });
    openApp(PAGE);
    await follow("Agregar la que falta");
    await tap("Categoría");
    await tap("Comida");
    isDown = true;
    await tap("Guardar");
    await screen.findByText(/No se pudo actualizar/);
    expect((await button("Agregar la que falta")).hasAttribute("disabled")).toBe(true);
  });

  test("al comparar, lo que falta sale de la respuesta y se paga cuando se confirma", async () => {
    card = buildCard();
    openApp(PAGE);
    await follow("Comparar con Azul");
    await type("4339");
    isDown = true;
    await tap("Guardar");
    await screen.findByText(/No se pudo actualizar/);
    expect(screen.getAllByText("$4,339.00").length).toBeGreaterThan(0);
    expect((await button("Ya la pagué")).hasAttribute("disabled")).toBe(true);
    isDown = false;
    await tap("Reintentar");
    await link("Ya la pagué");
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
