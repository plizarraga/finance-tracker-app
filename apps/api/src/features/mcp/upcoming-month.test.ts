import { buildNewTransferTemplate, buildStatementCapture, type TemplateBody } from "contract/test";
import { beforeEach, expect, test, vi } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { createCards } from "../cards/test/cards.ts";
import { createLedger, type Ledger } from "../movements/test/ledger.ts";
import { type LedgerTemplates, templatesOf } from "../templates/test/templates-of.ts";
import { assistantOf, type ConnectedAssistant } from "./test/assistant-of.ts";

/** Mediodía del 10 de diciembre en Hermosillo. */
const NOW = new Date("2026-12-10T19:00:00Z");

let my: Ledger;
let templates: LedgerTemplates;
let mcp: ConnectedAssistant;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  my = await createLedger(await signedInClient("ana"), {
    Débito: 100_000,
    Efectivo: 20_000,
    Tarjeta: -30_000,
  });
  templates = templatesOf(my);
  mcp = await assistantOf(my, { canRecord: false });
  return () => vi.useRealTimers();
});

const upcomingIn = async (month: string) => (await mcp.use("get_upcoming", { month })).body;

const create = async (body: TemplateBody) => {
  const { status } = await templates.create(body);
  if (status !== 201) throw new Error(`No se creó la plantilla de prueba: ${status}`);
};

test.each([
  ["en el mes de su siguiente fecha", "2026-12-15", 1, "2026-12", ["2026-12-15"]],
  ["en un mes posterior", "2026-12-15", 1, "2027-03", ["2027-03-15"]],
  ["el último día de un mes corto", "2026-12-31", 1, "2027-02", ["2027-02-28"]],
  ["el día elegido después de un mes corto", "2026-12-31", 1, "2027-03", ["2027-03-31"]],
  ["cada dos meses, en uno que toca", "2026-12-15", 2, "2027-02", ["2027-02-15"]],
  ["cada dos meses, no en uno que no toca", "2026-12-15", 2, "2027-01", []],
  ["cada año, al año siguiente", "2026-12-15", 12, "2027-12", ["2027-12-15"]],
  ["que ya tocaba, en el mes de su fecha", "2026-11-05", 1, "2026-11", ["2026-11-05"]],
  ["que ya tocaba, también en el mes de hoy", "2026-11-05", 1, "2026-12", ["2026-12-05"]],
  ["no antes de su siguiente fecha", "2027-01-15", 1, "2026-12", []],
])("una plantilla con fecha sale %s", async (_case, nextDate, repeatMonths, month, dates) => {
  await create(templates.monthly(nextDate, { repeatMonths }));

  const body = await upcomingIn(month);

  expect(body).toMatchObject({ month, templates: dates.map((date) => ({ date })) });
});

test("conserva el día elegido aunque su siguiente fecha caiga en un mes corto", async () => {
  await create(templates.monthly("2027-02-28", { anchorDay: 31 }));

  const body = await upcomingIn("2027-03");

  expect(body).toMatchObject({ templates: [{ date: "2027-03-31" }] });
});

test("suma cada tipo aparte, en orden de fecha, y deja fuera lo que no tiene monto", async () => {
  await create(templates.monthly("2026-12-20", { name: "Renta", cents: 800_000 }));
  await create(templates.monthly("2026-12-05", { name: "Internet", cents: 45_050 }));
  await create(templates.monthly("2026-12-12", { name: "Luz", cents: null }));
  await create(templates.template({ name: "Sin fecha", cents: 9_900 }));
  await create({
    ...templates.monthly("2026-12-15", { name: "Quincena", cents: 1_500_000 }),
    type: "income",
    categoryId: my.salary,
  });
  await create(
    buildNewTransferTemplate({
      name: "Ahorro",
      cents: 100_000,
      accountId: my.bank,
      toAccountId: my.cash,
      repeatMonths: 1,
      nextDate: "2026-12-16",
    }),
  );

  const body = await upcomingIn("2027-01");

  expect(body).toEqual({
    summary:
      "Enero de 2027: por registrar $8,450.50 de gastos, $15,000.00 de ingresos, $1,000.00 de transferencias y 1 plantilla sin monto.",
    month: "2027-01",
    totals: { expenses: "8450.50", income: "15000.00", transfers: "1000.00" },
    templates: [
      expect.objectContaining({ name: "Internet", date: "2027-01-05", next_date: "2026-12-05" }),
      expect.objectContaining({ name: "Quincena", date: "2027-01-15", type: "income" }),
      expect.objectContaining({ name: "Ahorro", date: "2027-01-16", type: "transfer" }),
      expect.objectContaining({ name: "Renta", date: "2027-01-20", amount: "8000.00" }),
    ],
    templates_without_amount: [
      expect.objectContaining({ name: "Luz", date: "2027-01-12", amount: null }),
    ],
    cards_to_pay: [],
  });
});

test("lo ya registrado de ese mes no entra", async () => {
  const { id } = await templates.createMonthly("2026-12-05");
  await my.create(templates.use(id, "2026-12-05", { date: "2026-12-05", cents: 30_000 }));

  const december = await upcomingIn("2026-12");
  const january = await upcomingIn("2027-01");

  expect(december).toMatchObject({ templates: [], totals: { expenses: "0.00" } });
  expect(january).toMatchObject({ templates: [{ id, date: "2027-01-05" }] });
});

test("la tarjeta sale solo en el mes en que vence y no se suma", async () => {
  await my.accounts.edit(my.card, { statementDay: 20 });
  const { status } = await createCards(my.client).capture(
    my.card,
    "2026-11-20",
    buildStatementCapture({ today: "2026-12-10", dueDate: "2026-12-12", bankCents: 30_000 }),
  );

  const november = await upcomingIn("2026-11");
  const december = await upcomingIn("2026-12");
  const january = await upcomingIn("2027-01");

  expect(status).toBe(200);
  expect(november).toMatchObject({ cards_to_pay: [] });
  expect(december).toMatchObject({
    summary: "Diciembre: $300.00 por pagar en «Tarjeta».",
    totals: { expenses: "0.00", income: "0.00", transfers: "0.00" },
    cards_to_pay: [{ account: "Tarjeta", due_date: "2026-12-12", amount: "300.00" }],
  });
  expect(january).toMatchObject({ cards_to_pay: [] });
});

test.each([
  ["completo si no se ha pagado nada", 0, { amount: "8450.00", minimum_payment: "420.00" }],
  ["menos lo ya pagado", 40_000, { amount: "8050.00", minimum_payment: "20.00" }],
  ["nulo si lo pagado ya lo cubre", 42_000, { amount: "8030.00", minimum_payment: null }],
])("el pago mínimo de la tarjeta va aparte: %s", async (_case, paidCents, expected) => {
  await my.accounts.edit(my.card, { statementDay: 20 });
  const { status } = await createCards(my.client).capture(
    my.card,
    "2026-11-20",
    buildStatementCapture({
      today: "2026-12-10",
      dueDate: "2026-12-12",
      bankCents: 845_000,
      minimumCents: 42_000,
    }),
  );
  if (paidCents > 0) {
    await my.create(my.transfer({ date: "2026-12-01", cents: paidCents, toAccountId: my.card }));
  }

  const { cards_to_pay: ofMonth } = await upcomingIn("2026-12");
  const { cards_to_pay: ofToday } = (await mcp.use("get_upcoming")).body;

  expect(status).toBe(200);
  expect(ofMonth).toMatchObject([expected]);
  expect(ofToday).toEqual(ofMonth);
});

test("una tarjeta sin comparar no inventa un pago mínimo", async () => {
  await my.accounts.edit(my.card, { statementDay: 5 });

  const { cards_to_pay } = await upcomingIn("2026-12");

  expect(cards_to_pay).toMatchObject([{ minimum_payment: null }]);
});

test("en el mismo mes, el resumen separa lo que falta registrar de la tarjeta", async () => {
  await create(templates.monthly("2026-12-15", { cents: 45_000 }));
  await my.accounts.edit(my.card, { statementDay: 5 });

  const { summary } = await upcomingIn("2026-12");

  expect(summary).toBe(
    "Diciembre: por registrar $450.00 de gastos; $300.00 por pagar en «Tarjeta».",
  );
});

test("el mes de hoy dice también lo que sigue pendiente de meses anteriores", async () => {
  await create(templates.monthly("2026-11-05", { repeatMonths: 12 }));
  // Sin capturar el corte del 20 de noviembre, se supone que vencía el último día de ese mes.
  await my.accounts.edit(my.card, { statementDay: 20 });

  const december = await upcomingIn("2026-12");
  const january = await upcomingIn("2027-01");

  expect(december).toMatchObject({
    summary:
      "Diciembre: 1 plantilla de meses anteriores sin registrar; $300.00 por pagar en «Tarjeta».",
    totals: { expenses: "0.00", income: "0.00", transfers: "0.00" },
    templates: [],
    templates_without_amount: [],
    cards_to_pay: [{ account: "Tarjeta", due_date: "2026-11-30", amount: "300.00" }],
  });
  expect(january).toMatchObject({
    summary: "Enero de 2027: no hay nada por registrar ni por pagar.",
    cards_to_pay: [],
  });
});

test.each([
  ["la cuenta de origen", () => my.accounts.archive(my.bank)],
  ["la cuenta de destino", () => my.accounts.archive(my.cash)],
  ["la categoría", () => my.categories.archive(my.food)],
])("también cuenta una plantilla con %s archivada", async (archived, archive) => {
  // Ya tocaba en noviembre: sale en diciembre y entre lo de meses anteriores.
  const schedule = { repeatMonths: 1, nextDate: "2026-11-05", cents: 30_000 };
  await create(
    archived === "la categoría"
      ? templates.template(schedule)
      : buildNewTransferTemplate({ ...schedule, accountId: my.bank, toAccountId: my.cash }),
  );
  const before = await upcomingIn("2026-12");
  const { status } = await archive();

  const after = await upcomingIn("2026-12");

  expect(before).toMatchObject({ templates: [{ date: "2026-12-05" }] });
  expect(status).toBe(200);
  expect(after).toEqual(before);
});

test("de un mes que ya terminó dice lo que quedó sin registrar", async () => {
  await create(templates.monthly("2026-11-05", { cents: 30_000 }));
  await create(templates.monthly("2026-11-08", { cents: null }));
  await create(templates.monthly("2026-11-09", { cents: null }));

  const { summary } = await upcomingIn("2026-11");

  expect(summary).toBe(
    "Noviembre: quedó sin registrar $300.00 de gastos y 2 plantillas sin monto.",
  );
});

test.each([
  ["2026-10", "Octubre: no quedó nada sin registrar."],
  ["2027-01", "Enero de 2027: no hay nada por registrar ni por pagar."],
])("un mes sin nada lo dice: %s", async (month, summary) => {
  const body = await upcomingIn(month);

  expect(body).toEqual({
    summary,
    month,
    totals: { expenses: "0.00", income: "0.00", transfers: "0.00" },
    templates: [],
    templates_without_amount: [],
    cards_to_pay: [],
  });
});

test("sin mes responde lo de hoy y los próximos días, con la misma forma de siempre", async () => {
  const due = await templates.createMonthly("2026-12-10");
  const soon = await templates.createMonthly("2026-12-17");
  await templates.createMonthly("2026-12-18");

  const { body } = await mcp.use("get_upcoming");

  expect(body).toEqual({
    summary: "1 por registrar; 1 en los próximos 7 días; noviembre sin cerrar.",
    due_templates: [expect.objectContaining({ id: due.id })],
    upcoming_templates: [expect.objectContaining({ id: soon.id })],
    cards_to_pay: [],
    month_to_close: "2026-11",
  });
});

test("si solo falta cerrar un mes, la frase empieza con mayúscula", async () => {
  const { body } = await mcp.use("get_upcoming");

  expect(body.summary).toBe("Noviembre sin cerrar.");
});
