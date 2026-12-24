import { type ExpenseBody, uniqueId } from "contract/test";
import { beforeEach, expect, test, vi } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { createLedger, type Ledger } from "../movements/test/ledger.ts";
import { assistantOf, type ConnectedAssistant } from "./test/assistant-of.ts";

/** Mediodía del 10 de diciembre en Hermosillo. */
const NOW = new Date("2026-12-10T19:00:00Z");
/** El mes pasado, con historia posible desde enero: las cuentas del libro abren ese mes. */
const MONTH = "2026-11";
/** Los nueve meses anteriores a `MONTH`, del más reciente al más viejo. */
const NINE_BEFORE = [
  "2026-10",
  "2026-09",
  "2026-08",
  "2026-07",
  "2026-06",
  "2026-05",
  "2026-04",
  "2026-03",
  "2026-02",
];

let my: Ledger;
let mcp: ConnectedAssistant;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  my = await createLedger(await signedInClient("ana"));
  mcp = await assistantOf(my, { canRecord: false });
  return () => vi.useRealTimers();
});

const summaryOf = async (month: string) => (await mcp.use("get_month_summary", { month })).body;

/** Un gasto igual, el día 5 de cada mes. */
const spendIn = (months: string[], change: Partial<ExpenseBody>) =>
  Promise.all(months.map((month) => my.create(my.expense({ date: `${month}-05`, ...change }))));

test("compara el total y cada categoría con el promedio de los meses anteriores", async () => {
  const bonus = await my.category("Bono", "income");
  const gym = await my.category("Gimnasio");
  await my.create(my.expense({ date: "2026-08-05", cents: 30_000 }));
  await my.create(my.expense({ date: "2026-10-05", cents: 15_000 }));
  await my.create(my.income({ date: "2026-09-15", cents: 80_000 }));
  await my.create(my.income({ date: "2026-10-15", cents: 100_000 }));
  await my.create(my.expense({ date: "2026-11-05", cents: 20_000 }));
  await my.create(my.expense({ date: "2026-11-06", cents: 5_000, categoryId: gym }));
  await my.create(my.income({ date: "2026-11-15", cents: 90_000 }));
  await my.create(my.income({ date: "2026-11-20", cents: 40_000, categoryId: bonus }));

  const body = await summaryOf(MONTH);

  expect(body).toMatchObject({
    monthly_averages: {
      expenses: { amount: "150.00", months: 3 },
      income: { amount: "900.00", months: 2 },
    },
    expenses_by_category: [
      { category: "Comida", amount: "200.00", monthly_average: "150.00" },
      { category: "Gimnasio", amount: "50.00", monthly_average: "0.00" },
    ],
    income_by_category: [
      { category: "Sueldo", amount: "900.00", monthly_average: "900.00" },
      { category: "Bono", amount: "400.00", monthly_average: "0.00" },
    ],
  });
});

test("sin meses anteriores el promedio es nulo, no cero", async () => {
  await my.create(my.expense({ date: "2026-11-05" }));
  await my.create(my.income({ date: "2026-11-15" }));

  const body = await summaryOf(MONTH);

  expect(body).toMatchObject({
    monthly_averages: { expenses: null, income: null },
    expenses_by_category: [{ monthly_average: null }],
    income_by_category: [{ monthly_average: null }],
    missing_habitual_categories: [],
  });
});

test("trae los cinco gastos y los cinco ingresos más grandes, sin transferencias ni ajustes", async () => {
  const date = "2026-11-05";
  for (const cents of [1_000, 7_000, 3_000, 5_000, 2_000, 6_000]) {
    await my.create(my.expense({ date, cents }));
    await my.create(my.income({ date, cents: cents * 10 }));
  }
  await my.create(my.transfer({ date, cents: 900_000 }));
  await my.create(my.adjustment({ date, cents: 900_000 }));
  await my.create(my.expense({ date: "2026-10-31", cents: 900_000 }));
  await my.create(my.expense({ date: "2026-12-01", cents: 900_000 }));

  const body = await summaryOf(MONTH);

  expect(body).toMatchObject({
    largest_expenses: ["70.00", "60.00", "50.00", "30.00", "20.00"].map((amount) => ({
      type: "expense",
      amount,
      date,
      account: "Débito",
      category: "Comida",
    })),
    largest_income: ["700.00", "600.00", "500.00", "300.00", "200.00"].map((amount) => ({
      type: "income",
      amount,
      category: "Sueldo",
    })),
  });
});

test("de dos gastos iguales va primero el más reciente", async () => {
  await my.create(my.expense({ date: "2026-11-05" }));
  await my.create(my.expense({ date: "2026-11-20" }));
  await my.create(my.expense({ date: "2026-11-10" }));

  const body = await summaryOf(MONTH);

  expect(body).toMatchObject({
    largest_expenses: [{ date: "2026-11-20" }, { date: "2026-11-10" }, { date: "2026-11-05" }],
  });
});

test("una categoría habitual cuyo gasto cayó en el mes anterior aparece como faltante, con su última fecha", async () => {
  const rent = await my.category("Renta");
  await spendIn(NINE_BEFORE, { categoryId: rent, cents: 90_000 });
  await my.create(my.expense({ date: "2026-10-30", categoryId: rent, cents: 99_000 }));
  await my.create(my.expense({ date: "2026-12-05", categoryId: rent, cents: 95_000 }));

  const body = await summaryOf(MONTH);

  expect(body).toMatchObject({
    summary: expect.stringContaining("No aparece 1 categoría habitual."),
    missing_habitual_categories: [
      {
        category_id: rent,
        category: "Renta",
        archived: false,
        monthly_average: "1010.00",
        last_expense: { date: "2026-10-30", amount: "990.00" },
      },
    ],
  });
});

test("con más de un año de historia reparte todo entre doce meses, también lo que se gastó en menos", async () => {
  const accountId = await my.account("Antigua", { openingDate: "2025-01-01" });
  const rent = await my.category("Renta");
  // Fuera de la ventana, que empieza en noviembre de 2025: no se suma, pero dice que ya había historia.
  await spendIn(["2025-03"], { accountId, cents: 990_000 });
  await spendIn(["2025-12", "2026-01", ...NINE_BEFORE.slice(2)], {
    accountId,
    categoryId: rent,
    cents: 120_000,
  });
  await spendIn(["2026-10", MONTH], { cents: 60_000 });

  const body = await summaryOf(MONTH);

  expect(body).toMatchObject({
    monthly_averages: { expenses: { amount: "950.00", months: 12 } },
    expenses_by_category: [{ category: "Comida", amount: "600.00", monthly_average: "50.00" }],
    missing_habitual_categories: [
      {
        category: "Renta",
        monthly_average: "900.00",
        last_expense: { date: "2026-08-05", amount: "1200.00" },
      },
    ],
  });
});

test("de dos gastos del mismo último día, da el que va primero en la lista de movimientos", async () => {
  const [low, high] = [uniqueId(), uniqueId()].toSorted();
  await spendIn(NINE_BEFORE.slice(1), {});
  // El que va primero se registra antes y es el menor: ni el orden de alta ni el monto lo deciden.
  await my.create(my.expense({ id: high, date: "2026-10-20", cents: 2_000 }));
  await my.create(my.expense({ id: low, date: "2026-10-20", cents: 7_000 }));

  const { movements } = await my.page({ to: "2026-10-31" });
  const body = await summaryOf(MONTH);

  expect(movements[0]).toMatchObject({ id: high, cents: 2_000 });
  expect(body).toMatchObject({
    missing_habitual_categories: [{ last_expense: { date: "2026-10-20", amount: "20.00" } }],
  });
});

test("es habitual con gasto en nueve meses, no en ocho aunque tenga más gastos", async () => {
  const rent = await my.category("Renta");
  await spendIn(NINE_BEFORE, { categoryId: rent });
  await spendIn(NINE_BEFORE.slice(0, 8), {});
  await spendIn(NINE_BEFORE.slice(0, 8), {});

  const body = await summaryOf(MONTH);

  expect(body).toMatchObject({ missing_habitual_categories: [{ category: "Renta" }] });
});

test("una categoría habitual con gasto en el mes no falta, y un ingreso habitual no se lista", async () => {
  await spendIn([...NINE_BEFORE, MONTH], {});
  await Promise.all(
    NINE_BEFORE.map((month) => my.create(my.income({ date: `${month}-15`, cents: 50_000 }))),
  );

  const body = await summaryOf(MONTH);

  expect(body).toMatchObject({ missing_habitual_categories: [] });
});

test("de más de cinco habituales lista las de mayor promedio y la frase dice cuántas son", async () => {
  for (const [name, cents] of [
    ["Agua", 1_000],
    ["Renta", 6_000],
    ["Luz", 3_000],
    ["Gas", 2_000],
    ["Escuela", 5_000],
    ["Seguro", 4_000],
  ] as const) {
    await spendIn(NINE_BEFORE, { categoryId: await my.category(name), cents });
  }

  const body = await summaryOf(MONTH);

  expect(body).toMatchObject({
    summary: expect.stringContaining("No aparecen 6 categorías habituales."),
    missing_habitual_categories: ["Renta", "Escuela", "Seguro", "Luz", "Gas"].map((category) => ({
      category,
    })),
  });
});

test("una categoría habitual ya archivada se lista marcada", async () => {
  await spendIn(NINE_BEFORE, {});
  await my.categories.archive(my.food);

  const body = await summaryOf(MONTH);

  expect(body).toMatchObject({
    missing_habitual_categories: [{ category: "Comida", archived: true }],
  });
});

test("el mes en curso lo dice, y lo habitual todavía no aparece", async () => {
  await spendIn([MONTH, ...NINE_BEFORE], {});

  const body = await summaryOf("2026-12");

  expect(body).toMatchObject({
    in_progress: true,
    summary:
      "Diciembre de 2026, sin terminar: entraron $0.00 y se gastaron $0.00. Todavía no aparece 1 categoría habitual.",
    missing_habitual_categories: [{ category: "Comida" }],
  });
});

test("un mes que ya pasó no está en curso", async () => {
  const body = await summaryOf(MONTH);

  expect(body).toMatchObject({
    in_progress: false,
    summary: "Noviembre de 2026: entraron $0.00 y se gastaron $0.00.",
  });
});

test("un mes que todavía no empieza no se compara ni le falta nada", async () => {
  await spendIn([MONTH, ...NINE_BEFORE], {});
  await my.create(my.income({ date: "2026-11-15" }));

  const body = await summaryOf("2027-01");

  expect(body).toMatchObject({
    in_progress: false,
    summary: "Enero de 2027 todavía no empieza: entraron $0.00 y se gastaron $0.00.",
    monthly_averages: { expenses: null, income: null },
    missing_habitual_categories: [],
  });
});

test("el último día el mes sigue en curso según la zona de la persona", async () => {
  // En UTC ya es 1 de diciembre; en Hermosillo son las 8 de la noche del 30 de noviembre.
  vi.setSystemTime(new Date("2026-12-01T03:00:00Z"));

  const body = await summaryOf(MONTH);

  expect(body).toMatchObject({ in_progress: true });
});

test("nada del resumen sale de los movimientos de otra persona", async () => {
  await spendIn(NINE_BEFORE, {});
  await my.create(my.expense({ date: "2026-11-05", categoryId: await my.category("Cine") }));
  await my.create(my.income({ date: "2026-10-15" }));
  await my.create(my.income({ date: "2026-11-15" }));
  const theirs = await assistantOf(await createLedger(await signedInClient("beto")));

  const { body } = await theirs.use("get_month_summary", { month: MONTH });

  expect(body).toMatchObject({
    monthly_averages: { expenses: null, income: null },
    expenses_by_category: [],
    income_by_category: [],
    largest_expenses: [],
    largest_income: [],
    missing_habitual_categories: [],
  });
});
