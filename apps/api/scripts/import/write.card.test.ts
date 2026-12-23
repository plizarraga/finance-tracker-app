import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { createAccounts } from "../../src/features/accounts/test/accounts.ts";
import { createCards } from "../../src/features/cards/test/cards.ts";
import { createClosings } from "../../src/features/closings/test/closings.ts";
import { signedInClient, type TestClient } from "../../src/test/client.ts";
import type { ImportConfigInput } from "./config.ts";
import { dataOf, dump, idOf, importFor } from "./imported-db.ts";
import { resultOf } from "./plan-of.ts";
import { baseRows, cardConfig, expenseRow, source } from "./test-source.ts";

const TODAY = "2026-02-20";

let ana: TestClient;
let my: ReturnType<typeof importFor>;
let cards: ReturnType<typeof createCards>;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T18:00:00Z`) });
  ana = await signedInClient("ana");
  my = importFor(ana);
  cards = createCards(ana);
});
afterEach(() => {
  vi.useRealTimers();
});

const withCard = (rows = baseRows(), change?: Parameters<typeof cardConfig>[0]) =>
  dataOf(rows, cardConfig(change));

test("la tarjeta entra con su día de corte y su límite", async () => {
  const limits = [{ fromDate: "2026-01-01", cents: 90_000 }];
  await my.run(withCard(baseRows(), { statementDay: 15, limits }));

  const card = await cards.get(await idOf("accounts", "Plástico"), TODAY);

  expect(card).toMatchObject({ statementDay: 15, limitCents: 90_000 });
});

test("repetirla respeta los límites puestos en la app", async () => {
  await my.run(withCard());
  const card = await idOf("accounts", "Plástico");
  await cards.setLimit(card, "2026-01-01", 95_000);
  await cards.setLimit(card, "2026-02-01", 99_000);
  const before = await dump();

  await my.run(withCard());

  expect(before.credit_limits).toMatchObject([{ cents: 95_000 }, { cents: 99_000 }]);
  expect(await dump()).toEqual(before);
});

test("haber cambiado el día de corte en la app no impide repetirla", async () => {
  await my.run(withCard());
  const card = await idOf("accounts", "Plástico");
  const { status } = await createAccounts(ana).edit(card, { statementDay: 20 });
  const before = await dump();

  await my.run(withCard());

  expect(status).toBe(200);
  expect(before.accounts).toContainEqual(
    expect.objectContaining({ name: "Plástico", statement_day: 20 }),
  );
  expect(await dump()).toEqual(before);
});

test("repetirla respeta lo capturado del banco en un corte", async () => {
  await my.run(withCard());
  const card = await idOf("accounts", "Plástico");
  const capture = { today: TODAY, bankCents: 5_000, dueDate: "2026-01-31" };
  await cards.capture(card, "2026-01-15", capture);
  const before = await dump();

  await my.run(withCard());

  expect(before.card_statements).toMatchObject([{ bank_cents: 5_000, due_date: "2026-01-31" }]);
  expect(await dump()).toEqual(before);
});

test("repetirla respeta las cuentas comprobadas de un mes", async () => {
  await my.run(withCard());
  const wallet = await idOf("accounts", "Cartera");
  await createClosings(ana).check("2026-01", wallet, { today: TODAY, answeredCents: 34_300 });
  const before = await dump();

  await my.run(withCard());

  expect(before.closing_accounts).toMatchObject([{ account_id: wallet, answered_cents: 34_300 }]);
  expect(before.month_closings).toHaveLength(1);
  expect(await dump()).toEqual(before);
});

test("repetirla respeta una compra importada que en la app entró en otro corte", async () => {
  const rows = baseRows();
  rows["2026"]?.expense.push(expenseRow("Zapatos", "$20.00", { account: "Plástico" }));
  await my.run(withCard(rows));
  const card = await idOf("accounts", "Plástico");
  const movementIds = [await idOf("movements", "Zapatos")];
  await cards.movePurchases(card, "2026-01-15", { movementIds, to: "next" });
  const before = await dump();

  await my.run(withCard(rows));

  expect(await my.find("zapatos")).toMatchObject([{ statementDate: "2026-02-15" }]);
  expect(await dump()).toEqual(before);
});

test("no avisa nada si la app tiene lo mismo que el archivo", async () => {
  const first = await my.run(withCard());

  const second = await my.run(withCard());

  expect([first, second]).toEqual([[], []]);
});

test("dice qué conservó de la app si el archivo trae otra cosa", async () => {
  const limits = [{ fromDate: "2026-01-01", cents: 90_000 }];
  const inFile = withCard(baseRows(), { statementDay: 15, limits });
  await my.run(inFile);
  const card = await idOf("accounts", "Plástico");
  await createAccounts(ana).edit(card, { statementDay: 20 });
  await cards.setLimit(card, "2026-01-01", 95_000);
  await cards.setLimit(card, "2026-02-01", 99_000);

  const kept = await my.run(inFile);

  expect(kept).toEqual([
    "Día de corte de «Plástico»: la app tiene 20 y el archivo dice 15.",
    "Límite de «Plástico» desde el 2026-01-01: la app tiene $950.00 y el archivo dice $900.00.",
  ]);
});

test("no avisa de lo que el archivo no trae", async () => {
  await my.run(withCard());
  const card = await idOf("accounts", "Plástico");
  await createAccounts(ana).edit(card, { statementDay: 20 });
  await cards.setLimit(card, "2026-01-01", 95_000);

  const kept = await my.run(dataOf());

  expect(kept).toEqual([]);
});

test.each<[string, Partial<ImportConfigInput["accounts"][number]>]>([
  ["no es de crédito", { kind: "cash" }],
  [
    "dos límites del 2026-01-01",
    { limits: [1, 2].map((cents) => ({ fromDate: "2026-01-01", cents })) },
  ],
  ["statementDay", { statementDay: 29 }],
])("la configuración no acepta una tarjeta con %s", (problem, change) => {
  const result = resultOf(source(baseRows(), cardConfig(change)));

  expect(result).toEqual({ plan: undefined, errors: expect.stringContaining(problem) });
});
