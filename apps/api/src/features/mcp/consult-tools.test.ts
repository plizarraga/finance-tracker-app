import { formatCents } from "contract";
import { uniqueId } from "contract/test";
import { beforeEach, expect, test, vi } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { createCards } from "../cards/test/cards.ts";
import { createClosings } from "../closings/test/closings.ts";
import { createMarchClosing } from "../closings/test/march-closing.ts";
import { createLedger, type Ledger } from "../movements/test/ledger.ts";
import { templatesOf } from "../templates/test/templates-of.ts";
import { assistantOf, type ConnectedAssistant } from "./test/assistant-of.ts";

/** Mediodía del 2 de abril en Hermosillo. */
const NOW = new Date("2026-04-02T19:00:00Z");

let my: Ledger;
let mcp: ConnectedAssistant;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  my = await createLedger(await signedInClient("ana"), {
    Débito: 100_000,
    Efectivo: 20_000,
    Tarjeta: -30_000,
  });
  mcp = await assistantOf(my, { canRecord: false });
  return () => vi.useRealTimers();
});

test("las cuentas archivadas se listan marcadas y no salen entre los saldos", async () => {
  await my.accounts.archive(my.cash);

  const { body: listed } = await mcp.use("list_accounts");
  const { body: balances } = await mcp.use("get_balances");

  expect(listed).toMatchObject({
    accounts: expect.arrayContaining([
      expect.objectContaining({ id: my.cash, name: "Efectivo", archived: true }),
    ]),
  });
  expect(balances).toMatchObject({
    total: "700.00",
    accounts: [{ name: "Débito" }, { name: "Tarjeta" }],
  });
});

test("los saldos dicen lo que se debe en la tarjeta y el crédito disponible", async () => {
  await createCards(my.client).setLimit(my.card, "2026-01-01", 500_000);

  const { body } = await mcp.use("get_balances");

  expect(body).toMatchObject({
    summary: "En total hay $900.00, ya restado lo que debes.",
    total: "900.00",
    accounts: [
      { id: my.bank, balance: "1000.00" },
      { id: my.cash, balance: "200.00" },
      { id: my.card, balance: "-300.00", owed: "300.00", available_credit: "4700.00" },
    ],
  });
});

test("las categorías y las plantillas se listan con sus ids", async () => {
  const template = await templatesOf(my).createMonthly("2026-04-15");

  const { body: categories } = await mcp.use("list_categories");
  const { body: templates } = await mcp.use("list_templates");

  expect(categories).toMatchObject({
    categories: expect.arrayContaining([
      { id: my.food, name: "Comida", kind: "expense", essential: false, archived: false },
    ]),
  });
  expect(templates).toMatchObject({
    templates: [{ id: template.id, name: template.name, next_date: "2026-04-15" }],
  });
});

test("los movimientos se buscan con todos los filtros a la vez", async () => {
  const { body: tacos } = await my.create(my.expense({ name: "Tacos", cents: 12_345 }));
  await my.create(my.expense({ name: "Tacos", date: "2026-01-15" }));
  await my.create(my.expense({ name: "Tacos", accountId: my.cash }));
  await my.create(my.income({ name: "Tacos" }));

  const { body } = await mcp.use("search_movements", {
    text: "taco",
    from: "2026-03-01",
    to: "2026-03-31",
    account_id: my.bank,
    category_id: my.food,
    type: "expense",
  });

  expect(body).toEqual({
    summary: "1 movimiento.",
    movements: [
      {
        id: tacos.id,
        type: "expense",
        date: "2026-03-10",
        name: "Tacos",
        amount: "123.45",
        account_id: my.bank,
        account: "Débito",
        category_id: my.food,
        category: "Comida",
      },
    ],
    next_cursor: null,
  });
});

test("la búsqueda sigue en la página siguiente con su cursor", async () => {
  await my.create(my.expense({ name: "Primero", date: "2026-03-01" }));
  await my.create(my.expense({ name: "Segundo", date: "2026-03-02" }));
  const { body: first } = await mcp.use("search_movements", { limit: 1 });

  const { body: second } = await mcp.use("search_movements", {
    limit: 1,
    cursor: first["next_cursor"],
  });

  expect(first).toMatchObject({ movements: [{ name: "Segundo" }] });
  expect(second).toMatchObject({ movements: [{ name: "Primero" }], next_cursor: null });
});

test("las sumas respetan los filtros y dicen el nombre de cada grupo", async () => {
  await my.create(my.expense({ cents: 1_000 }));
  await my.create(my.expense({ cents: 2_050 }));
  await my.create(my.expense({ cents: 9_999, date: "2026-01-15" }));

  const { body } = await mcp.use("sum_movements", {
    from: "2026-03-01",
    type: "expense",
    group_by: "category",
  });

  expect(body).toMatchObject({
    totals: [
      {
        type: "expense",
        category_id: my.food,
        category: "Comida",
        amount: "30.50",
        count: 2,
        average: "15.25",
      },
    ],
  });
});

test("el resumen de un mes no cuenta las transferencias ni los ajustes como gasto o ingreso", async () => {
  await my.create(my.income({ cents: 50_000 }));
  await my.create(my.expense({ cents: 12_000 }));
  await my.create(my.transfer({ cents: 7_000 }));
  await my.create(my.adjustment({ cents: -300 }));

  const { body } = await mcp.use("get_month_summary", { month: "2026-03" });

  expect(body).toMatchObject({
    month: "2026-03",
    closed: false,
    income: "500.00",
    expenses: "120.00",
    net: "380.00",
    adjustments: "-3.00",
    expenses_by_category: [{ category: "Comida", amount: "120.00" }],
    income_by_category: [{ category: "Sueldo", amount: "500.00" }],
  });
});

test("sin decir el mes, el resumen es del mes en curso", async () => {
  await my.create(my.expense({ date: "2026-04-01", cents: 4_200 }));

  const { body } = await mcp.use("get_month_summary");

  expect(body).toMatchObject({ month: "2026-04", expenses: "42.00" });
});

test("lo que toca junta plantillas, la tarjeta por pagar y el mes sin cerrar", async () => {
  const templates = templatesOf(my);
  const overdue = await templates.createMonthly("2026-04-01");
  const upcoming = await templates.createMonthly("2026-04-09");
  await templates.createMonthly("2026-04-10");
  await my.accounts.edit(my.card, { statementDay: 20 });

  const { body } = await mcp.use("get_upcoming");

  expect(body).toMatchObject({
    due_templates: [{ id: overdue.id }],
    upcoming_templates: [{ id: upcoming.id }],
    cards_to_pay: [
      {
        account: "Tarjeta",
        statement_date: "2026-03-20",
        amount: "300.00",
        due_date: "2026-03-31",
      },
    ],
    month_to_close: "2026-03",
  });
});

test("un mes ya cerrado no toca cerrarlo y su resumen lo dice", async () => {
  await (await createMarchClosing(my, 500_000)).closeAll();

  const { body: upcoming } = await mcp.use("get_upcoming");
  const { body: summary } = await mcp.use("get_month_summary", { month: "2026-03" });

  expect(upcoming).toMatchObject({ month_to_close: null });
  expect(summary).toMatchObject({ closed: true });
});

test("cuadrar una cuenta que coincide no da diferencia", async () => {
  const { body } = await mcp.use("reconcile_account", { account_id: my.bank, balance: "1000.00" });

  expect(body).toMatchObject({
    summary: "«Débito» cuadra.",
    matches: true,
    difference: "0.00",
    hints: [],
  });
});

test("cuadrar da la diferencia con sus pistas y no guarda nada", async () => {
  const closing = await createMarchClosing(my, 500_000);
  const twin = my.expense({ name: "Café", cents: 4_500, date: "2026-04-01" });
  await my.create({ ...twin, id: uniqueId() });
  await my.create({ ...twin, id: uniqueId() });

  const { body } = await mcp.use("reconcile_account", { account_id: my.bank, balance: "955.00" });
  const saved = await closing.list();

  expect(body).toMatchObject({
    summary: "En «Débito» el banco tiene $45.00 más que la app.",
    matches: false,
    app_balance: "910.00",
    difference: "45.00",
    hints: [
      { kind: "duplicate", movements: [{ name: "Café" }, { name: "Café" }] },
      { kind: "in_transit" },
      { kind: "in_transit" },
    ],
  });
  expect(saved).toEqual([]);
});

test.each([
  ["cerca de lo de siempre, no avisa", "43.00", false, "Suele dar $11.00."],
  [
    "lejos de lo de siempre, avisa como la app",
    "63.00",
    true,
    "Suele dar $11.00: revisa que no falte algo más antes de registrarlo.",
  ],
])("la pista de un rendimiento %s", async (_case, balance, unusual, notice) => {
  const id = await my.account("Inversión", { earnsYield: true, openingCents: 0 });
  const earn = (date: string, cents: number) =>
    my.create(my.income({ accountId: id, name: "Rendimiento", date, cents }));
  await earn("2026-01-31", 1_000);
  await earn("2026-02-28", 1_200);
  await earn("2026-03-31", 1_100);

  const { body } = await mcp.use("reconcile_account", { account_id: id, balance });

  expect(body).toMatchObject({
    hints: [
      {
        kind: "yield",
        explanation: `Puede ser un rendimiento que falta registrar. ${notice}`,
        usual_income: "11.00",
        unusual,
      },
    ],
  });
});

test("con pocos rendimientos anteriores, la pista no dice cuánto suele dar", async () => {
  const id = await my.account("Inversión", { earnsYield: true, openingCents: 0 });

  const { body } = await mcp.use("reconcile_account", { account_id: id, balance: "10.00" });

  expect(body).toMatchObject({
    hints: [
      {
        explanation: "Puede ser un rendimiento que falta registrar.",
        usual_income: null,
        unusual: false,
      },
    ],
  });
});

/** Un pendiente de Débito, para que no cuente en ninguno de los dos caminos. */
const createPending = async () => (await my.create(my.expense({ cents: 2_500 }))).body.id;

test.each([
  ["débito", async () => ({ id: my.bank, pendingIds: [] })],
  ["débito con un pendiente", async () => ({ id: my.bank, pendingIds: [await createPending()] })],
  ["crédito", async () => ({ id: my.card, pendingIds: [] })],
])("en %s da lo mismo que el cierre de mes", async (_case, prepare) => {
  await createCards(my.client).setLimit(my.card, "2026-01-01", 500_000);
  await my.create(my.expense({ accountId: my.card, cents: 7_000 }));
  const { id, pendingIds } = await prepare();
  const check = { today: "2026-04-02", answeredCents: 91_234, pendingIds };
  const inApp = await createClosings(my.client).check("2026-04", id, check);
  if (inApp.status !== 200) throw new Error(`No se comprobó la cuenta: ${inApp.status}`);

  const { body } = await mcp.use("reconcile_account", { account_id: id, balance: "912.34" });

  const { bankCents, expectedCents, differenceCents } = inApp.body.account;
  expect(body).toMatchObject({
    bank_balance: formatCents(bankCents ?? 0).replaceAll(",", ""),
    app_balance: formatCents(expectedCents).replaceAll(",", ""),
    difference: formatCents(differenceCents ?? 0).replaceAll(",", ""),
    excluded_pending_ids: pendingIds,
  });
});

test("en la tarjeta se cuadra con el crédito disponible", async () => {
  await createCards(my.client).setLimit(my.card, "2026-01-01", 500_000);

  const { body } = await mcp.use("reconcile_account", { account_id: my.card, balance: "4650.00" });

  expect(body).toMatchObject({ difference: "-50.00" });
});

test("no se cuadra una tarjeta sin límite, una cuenta archivada ni una que no existe", async () => {
  await my.accounts.archive(my.cash);
  const reconcile = (id: string) =>
    mcp.use("reconcile_account", { account_id: id, balance: "1.00" });

  const replies = [await reconcile(my.card), await reconcile(my.cash), await reconcile(uniqueId())];

  expect(replies).toMatchObject([
    { isError: true, body: { error: "credit_limit_missing" } },
    { isError: true, body: { error: "account_archived" } },
    { isError: true, body: { error: "account_not_found" } },
  ]);
});

test("ninguna consulta alcanza lo de otra persona", async () => {
  await templatesOf(my).createMonthly("2026-04-01");
  await my.create(my.expense());
  const theirs = await assistantOf(await createLedger(await signedInClient("beto")));

  const seen = JSON.stringify([
    await theirs.use("list_accounts"),
    await theirs.use("get_balances"),
    await theirs.use("list_categories"),
    await theirs.use("list_templates"),
    await theirs.use("search_movements"),
    await theirs.use("search_movements", { account_id: my.bank }),
    await theirs.use("sum_movements", { group_by: "account" }),
    await theirs.use("get_month_summary", { month: "2026-03" }),
    await theirs.use("get_upcoming"),
    await theirs.use("get_upcoming", { month: "2026-04" }),
    await theirs.use("reconcile_account", { account_id: my.bank, balance: "1.00" }),
  ]);

  expect([my.bank, my.cash, my.card, my.food, my.salary].filter((id) => seen.includes(id))).toEqual(
    [],
  );
  expect(seen).toContain('"movements":[]');
  expect(seen).toContain("account_not_found");
});

test.each([
  ["un dato que no conoce", "list_accounts", { cuenta: "x" }],
  ["una fecha que no existe", "search_movements", { from: "2026-02-30" }],
  ["un mes mal escrito", "get_month_summary", { month: "marzo" }],
  ["un mes que no existe", "get_upcoming", { month: "2026-13" }],
])("explica en español por qué no acepta %s", async (_case, name, args) => {
  const reply = await mcp.use(name, args);

  expect(reply).toMatchObject({
    isError: true,
    body: { error: "invalid_request", message: expect.stringMatching(/^Revisa los datos\. /) },
  });
});

test("todas las consultas se anuncian como de solo lectura", async () => {
  const tools = await mcp.tools();

  expect(tools.length).toBeGreaterThan(5);
  expect(tools.map(({ annotations }) => annotations)).toEqual(
    tools.map(() => ({
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    })),
  );
});
