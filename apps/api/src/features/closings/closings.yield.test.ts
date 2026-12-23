import type { IncomeBody } from "contract/test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { createLedger, type Ledger, type Openings } from "../movements/test/ledger.ts";
import { createMarchClosing, LAST_DAY, type MarchClosing, TODAY } from "./test/march-closing.ts";

const OPENINGS: Openings = { Débito: 100_000, Efectivo: 20_000, Tarjeta: -30_000 };
const LIMIT = 100_000;

let my: Ledger;
let march: MarchClosing;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T18:00:00Z`) });
  my = await createLedger(await signedInClient("ana"), OPENINGS);
  march = await createMarchClosing(my, LIMIT);
});
afterEach(() => {
  vi.useRealTimers();
});

/** Una cuenta que empieza en cero y da rendimientos, y cómo registrárselos. */
const createInvestment = async (name = "Inversión") => {
  const id = await my.account(name, { kind: "investment", earnsYield: true, openingCents: 0 });
  const categoryId = await my.category("Rendimientos", "income");
  const earn = (date: string, cents: number) =>
    my.create(my.income({ accountId: id, categoryId, name: "Rendimiento mensual", date, cents }));
  return { id, categoryId, earn };
};

test("propone el ingreso con los datos del último, y no lo registra", async () => {
  const { id, categoryId, earn } = await createInvestment();
  await earn("2026-01-31", 1_000);
  await earn("2026-02-28", 1_100);

  const { hints } = await march.resultOfCheck(id, 3_000);

  expect(hints).toMatchObject([
    {
      kind: "yield",
      movements: [{ date: "2026-02-28" }],
      action: {
        type: "create_income",
        cents: 3_000 - 1_000 - 1_100,
        accountId: id,
        categoryId,
        name: "Rendimiento mensual",
        date: LAST_DAY,
      },
      usualCents: null,
      unusual: false,
    },
  ]);
  expect((await my.balances()).Inversión).toBe(1_000 + 1_100);
});

test.each([
  ["cerca de lo de siempre es normal", 1_200, false],
  ["más del doble no es normal", 2_300, true],
  ["menos de la mitad no es normal", 400, true],
])("con tres anteriores, %s", async (_, cents, unusual) => {
  const { id, earn } = await createInvestment();
  await earn("2026-01-15", 1_000);
  await earn("2026-02-15", 1_200);
  await earn("2026-03-15", 1_100);

  const { hints } = await march.resultOfCheck(id, 1_000 + 1_200 + 1_100 + cents);

  expect(hints.at(-1)).toMatchObject({ kind: "yield", usualCents: 1_100, unusual });
});

test("lo normal sale de los últimos seis: uno más viejo ya no cuenta", async () => {
  const { id, earn } = await createInvestment();
  await earn("2026-01-05", 9_000);
  await earn("2026-01-20", 1_000);
  await earn("2026-02-05", 1_100);
  await earn("2026-02-20", 1_200);
  await earn("2026-03-05", 1_300);
  await earn("2026-03-15", 1_400);
  await earn("2026-03-25", 1_500);

  const { hints } = await march.resultOfCheck(id, 20_000);

  expect(hints.at(-1)).toMatchObject({ kind: "yield", usualCents: (1_200 + 1_300) / 2 });
});

test("en una cuenta que abrió después del mes que se cierra, propone el día de su apertura", async () => {
  const openingDate = "2026-04-01";
  const { id } = await createInvestment();
  await my.accounts.edit(id, { openingDate });

  const { hints } = await march.resultOfCheck(id, 500);

  expect(hints).toMatchObject([{ kind: "yield", action: { date: openingDate } }]);
});

describe("cuál fue el rendimiento anterior", () => {
  /** Una cuenta que se llama como un rendimiento, con dos ingresos que no lo son. */
  const createLookalikes = async () => {
    const { id, categoryId } = await createInvestment("Rendimientos BancoX");
    const plain = await my.category("Depósitos", "income");
    const income = (date: string, change: Partial<IncomeBody>) =>
      my.income({ accountId: id, categoryId: plain, date, cents: 100, ...change });
    await my.create(income("2026-03-20", { name: "Aportación" }));
    await my.create(income("2026-03-21", { name: "Interesante" }));
    return { id, categoryId, income };
  };

  test("no lo reconoce por cómo se llama la cuenta ni por una palabra que se parece", async () => {
    const { id } = await createLookalikes();

    const { hints } = await march.resultOfCheck(id, 50_000);

    expect(hints.at(-1)).toMatchObject({ kind: "yield", movements: [] });
  });

  test.each([
    ["nombre", () => ({ name: "Rendimiento: BancoX" })],
    ["nota", () => ({ name: "Abono", note: "INTERÉS de marzo" })],
    ["categoría", (yields: string) => ({ name: "Abono", categoryId: yields })],
  ])("lo reconoce por su %s, aunque haya otros ingresos después", async (_, changeWith) => {
    const { id, categoryId, income } = await createLookalikes();
    const { body } = await my.create(income("2026-03-10", changeWith(categoryId)));

    const { hints } = await march.resultOfCheck(id, 50_000);

    expect(hints.at(-1)).toMatchObject({ kind: "yield", movements: [{ id: body.id }] });
  });
});

test("sin uno anterior lo propone sin categoría", async () => {
  const { id } = await createInvestment();

  const { hints } = await march.resultOfCheck(id, 500);

  expect(hints).toMatchObject([
    { kind: "yield", movements: [], action: { categoryId: null, name: "Rendimiento" } },
  ]);
});

test("no lo propone si el banco tiene de menos", async () => {
  const { id } = await createInvestment();

  const { hints } = await march.resultOfCheck(id, -500);

  expect(hints).toEqual([]);
});

test("no lo propone en una cuenta que no da rendimientos", async () => {
  const { hints } = await march.resultOfCheck(my.bank, OPENINGS.Débito + 500);

  expect(hints).toEqual([]);
});
