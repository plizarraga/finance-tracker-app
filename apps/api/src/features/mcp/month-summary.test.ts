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
    summary: expect.stringContaining(
      "No aparece 1 categoría habitual: «Renta» (último gasto: $990.00 el 30 de octubre; puede ser el de noviembre, adelantado).",
    ),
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

test.each([
  { date: "2026-10-28", early: false },
  { date: "2026-10-29", early: true },
])(
  "un último gasto del $date puede ser el del mes, adelantado: $early",
  async ({ date, early }) => {
    await spendIn(NINE_BEFORE, {});
    await my.create(my.expense({ date }));

    const { summary } = await summaryOf(MONTH);

    expect(summary).toContain("(último gasto: ");
    expect(String(summary).includes("puede ser el de noviembre, adelantado")).toBe(early);
  },
);

test("la frase nombra juntas dos categorías que faltan, cada una con su último gasto", async () => {
  const rent = await my.category("Renta");
  await spendIn(NINE_BEFORE, { cents: 1_000 });
  await spendIn(NINE_BEFORE, { categoryId: rent, cents: 90_000 });

  const body = await summaryOf(MONTH);

  expect(body).toMatchObject({
    summary: expect.stringContaining(
      "No aparecen 2 categorías habituales: «Renta» (último gasto: $900.00 el 5 de octubre) y «Comida» (último gasto: $10.00 el 5 de octubre).",
    ),
  });
});

test.each([
  { incomeCents: 150_000, balance: "$300.00", net: "300.00" },
  { incomeCents: 100_000, balance: "−$200.00", net: "-200.00" },
])("la frase dice el balance con su monto: $balance", async ({ incomeCents, balance, net }) => {
  await my.create(my.income({ date: "2026-11-15", cents: incomeCents }));
  await my.create(my.expense({ date: "2026-11-05", cents: 120_000 }));

  const body = await summaryOf(MONTH);

  expect(body).toMatchObject({ net, summary: expect.stringContaining(` Balance: ${balance}.`) });
});

test.each([
  ["más", 25_000, "$250.00, $100.00 más que tu promedio", "$150.00"],
  ["menos", 5_000, "$50.00, $100.00 menos que tu promedio", "$350.00"],
  ["lo mismo", 15_000, "$150.00, lo mismo que tu promedio", "$250.00"],
])("de un mes terminado dice si gastaste %s que tu promedio", async (_, cents, spent, balance) => {
  await spendIn(["2026-09"], { cents: 20_000 });
  await spendIn(["2026-10"], { cents: 10_000 });
  await spendIn([MONTH], { cents });
  await my.create(my.income({ date: "2026-11-15", cents: 40_000 }));

  const { summary } = await summaryOf(MONTH);

  expect(String(summary)).toContain(
    `En noviembre gastaste ${spent}. Ingresos: $400.00. Balance: ${balance}. En lo que más gastaste: «Comida» $`,
  );
  expect(String(summary).endsWith(" (promedio: $150.00).")).toBe(true);
});

test("sin meses anteriores la frase no compara ni da promedios", async () => {
  await spendIn([MONTH], { cents: 12_000 });

  const { summary } = await summaryOf(MONTH);

  expect(summary).toBe(
    "En noviembre gastaste $120.00. Ingresos: $0.00. Balance: −$120.00. En lo que más gastaste: «Comida» $120.00.",
  );
});

test("con un solo mes anterior la frase dice que es el único para comparar", async () => {
  await spendIn(["2026-10"], { cents: 10_000 });
  await spendIn([MONTH], { cents: 12_000 });

  const { summary } = await summaryOf(MONTH);

  expect(summary).toContain(
    "En noviembre gastaste $120.00, $20.00 más que tu promedio. Fueron $100.00 el mes anterior, el único para comparar. Ingresos:",
  );
});

test("del mes en curso dice cuánto llevas y cuánto es uno completo, sin compararlos", async () => {
  await spendIn(["2026-10"], { cents: 10_000 });
  await spendIn([MONTH], { cents: 20_000 });
  await spendIn(["2026-12"], { cents: 9_000 });
  await my.create(my.income({ date: "2026-12-01", cents: 30_000 }));

  const { summary } = await summaryOf("2026-12");

  expect(summary).toBe(
    "En diciembre llevas gastado $90.00. Un mes completo son $150.00 en promedio, según los 2 meses anteriores. Ingresos: $300.00. Balance hasta hoy: $210.00. En lo que más gastaste: «Comida» $90.00 (promedio: $150.00).",
  );
});

test("de un mes terminado dice también el promedio de ingresos, el mismo de los datos", async () => {
  await my.create(my.income({ date: "2026-09-15", cents: 800_000 }));
  await my.create(my.income({ date: "2026-10-15", cents: 1_000_000 }));
  await my.create(my.income({ date: "2026-11-15", cents: 40_000 }));

  const body = await summaryOf(MONTH);

  expect(body).toMatchObject({
    summary:
      "En noviembre gastaste $0.00. Ingresos: $400.00 (promedio: $9,000.00). Balance: $400.00.",
    monthly_averages: { income: { amount: "9000.00", months: 2 } },
  });
});

test("sin ingresos en los meses anteriores no da su promedio, aunque sí compare los gastos", async () => {
  await spendIn(["2026-10", MONTH], { cents: 10_000 });
  await my.create(my.income({ date: "2026-11-15", cents: 40_000 }));

  const body = await summaryOf(MONTH);

  expect(body).toMatchObject({
    summary: expect.stringContaining(" Ingresos: $400.00. Balance: $300.00."),
    monthly_averages: { expenses: { amount: "100.00" }, income: null },
  });
});

test("del mes en curso no dice el promedio de ingresos, aunque lo haya", async () => {
  await my.create(my.income({ date: "2026-11-15", cents: 900_000 }));
  await my.create(my.income({ date: "2026-12-01", cents: 40_000 }));

  const body = await summaryOf("2026-12");

  expect(body).toMatchObject({
    summary: "En diciembre llevas gastado $0.00. Ingresos: $400.00. Balance hasta hoy: $400.00.",
    monthly_averages: { income: { amount: "9000.00", months: 1 } },
  });
});

test("nombra las tres categorías en que más gastaste, de mayor a menor", async () => {
  for (const [name, cents] of [
    ["Agua", 1_000],
    ["Renta", 90_000],
    ["Súper", 41_000],
    ["Luz", 23_000],
  ] as const) {
    await spendIn([MONTH], { categoryId: await my.category(name), cents });
  }

  const { summary } = await summaryOf(MONTH);

  expect(
    String(summary).endsWith(
      "En lo que más gastaste: «Renta» $900.00, «Súper» $410.00 y «Luz» $230.00.",
    ),
  ).toBe(true);
});

test("con solo ingresos no nombra categorías de gasto", async () => {
  await my.create(my.income({ date: "2026-11-15", cents: 40_000 }));

  const { summary } = await summaryOf(MONTH);

  expect(summary).toBe("En noviembre gastaste $0.00. Ingresos: $400.00. Balance: $400.00.");
});

test("de un mes de otro año dice el año", async () => {
  const accountId = await my.account("Antigua", { openingDate: "2025-01-01" });
  await spendIn(["2025-12"], { accountId, cents: 12_000 });

  const { summary } = await summaryOf("2025-12");

  expect(summary).toContain("En diciembre de 2025 gastaste $120.00.");
});

test("de un mes que aún no empieza y ya tiene algo registrado siguen sus cifras", async () => {
  vi.setSystemTime(new Date("2026-12-31T19:00:00Z"));
  // La app acepta un día más que el de hoy: así llega algo de un mes que no empieza.
  await my.create(my.expense({ date: "2027-01-01", cents: 12_000 }));

  const { summary } = await summaryOf("2027-01");

  expect(summary).toBe(
    "Enero de 2027 aún no empieza. Gastos: $120.00. Ingresos: $0.00. Balance: −$120.00. En lo que más gastaste: «Comida» $120.00.",
  );
});

test("cuenta todos los gastos y los ingresos del mes, no solo los que se listan", async () => {
  const gym = await my.category("Gimnasio");
  const dates = ["2026-11-01", "2026-11-05", "2026-11-10", "2026-11-30"];
  await Promise.all(
    dates.flatMap((date) => [
      my.create(my.expense({ date })),
      my.create(my.expense({ date, categoryId: gym })),
    ]),
  );
  await my.create(my.income({ date: "2026-11-15" }));
  await my.create(my.income({ date: "2026-11-30" }));
  await my.create(my.transfer({ date: "2026-11-15" }));
  await my.create(my.adjustment({ date: "2026-11-15" }));
  await my.create(my.expense({ date: "2026-10-31" }));

  const body = await summaryOf(MONTH);

  expect(body).toMatchObject({ expense_count: 8, income_count: 2 });
});

test("la herramienta dice cómo se llama net, para quien no lee las instrucciones", async () => {
  const tool = (await mcp.tools()).find(({ name }) => name === "get_month_summary");

  expect(tool?.description).toMatch(/- net: .*«balance»/);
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
  // El último registrado va primero, y es el de menor id y menor monto: ninguno de los dos lo decide.
  await my.create(my.expense({ id: high, date: "2026-10-20", cents: 7_000 }));
  vi.setSystemTime(NOW.getTime() + 1);
  await my.create(my.expense({ id: low, date: "2026-10-20", cents: 2_000 }));

  const { movements } = await my.page({ to: "2026-10-31" });
  const body = await summaryOf(MONTH);

  expect(movements[0]).toMatchObject({ id: low, cents: 2_000 });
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

test("de más de cinco habituales lista las de mayor promedio y la frase nombra tres y cuántas son", async () => {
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
    summary: expect.stringContaining(
      "No aparecen 6 categorías habituales: «Renta» (último gasto: $60.00 el 5 de octubre), «Escuela» (último gasto: $50.00 el 5 de octubre), «Seguro» (último gasto: $40.00 el 5 de octubre) y 3 más.",
    ),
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

test("el mes en curso lo dice, y lo habitual solo todavía no aparece, aunque su último gasto sea reciente", async () => {
  await spendIn([MONTH, ...NINE_BEFORE], {});
  await my.create(my.expense({ date: "2026-11-30", cents: 3_000 }));

  const body = await summaryOf("2026-12");

  expect(body).toMatchObject({
    in_progress: true,
    summary:
      "Sin gastos ni ingresos en diciembre. Aún no aparece 1 categoría habitual: «Comida» (último gasto: $30.00 el 30 de noviembre).",
    missing_habitual_categories: [{ category: "Comida" }],
  });
});

test("un mes que ya pasó no está en curso", async () => {
  const body = await summaryOf(MONTH);

  expect(body).toMatchObject({
    in_progress: false,
    summary: "Sin gastos ni ingresos en noviembre.",
  });
});

test("un mes que todavía no empieza no se compara ni le falta nada", async () => {
  await spendIn([MONTH, ...NINE_BEFORE], {});
  await my.create(my.income({ date: "2026-11-15" }));

  const body = await summaryOf("2027-01");

  expect(body).toMatchObject({
    in_progress: false,
    summary: "Enero de 2027 aún no empieza.",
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
