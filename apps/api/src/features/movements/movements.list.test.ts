import { env } from "cloudflare:workers";
import type { Movement } from "contract";
import { beforeEach, describe, expect, test } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { failsWith } from "../../test/fails-with.ts";
import { importMovements } from "./test/import-movements.ts";
import { createLedger, type Ledger } from "./test/ledger.ts";

let my: Ledger;
beforeEach(async () => {
  my = await createLedger(await signedInClient("ana"));
});

/** Todas las páginas de la lista, siguiendo el cursor de cada una. */
const readPages = async (limit: string) => {
  const pages: Movement[][] = [];
  let cursor: string | null = null;
  do {
    const page = await my.page({ limit, ...(cursor && { cursor }) });
    pages.push(page.movements);
    cursor = page.nextCursor;
  } while (cursor);
  return pages;
};

describe("con 23 movimientos en 5 días", () => {
  /** De a 4, varias páginas cortan a mitad de un día. */
  const PER_PAGE = 4;
  const dates = Array.from({ length: 23 }, (_, i) => `2026-02-0${(i % 5) + 1}`);
  beforeEach(async () => {
    const { bank: accountId, food: categoryId } = my;
    await importMovements(
      env.DB,
      my.client.userId,
      dates.map((date) => ({ type: "expense", cents: 1, accountId, categoryId, date })),
    );
  });

  test("las páginas no repiten ni saltan ninguno", async () => {
    const pages = await readPages(String(PER_PAGE));
    const ids = pages.flat().map(({ id }) => id);

    expect(pages).toHaveLength(Math.ceil(dates.length / PER_PAGE));
    expect(ids).toHaveLength(dates.length);
    expect(new Set(ids).size).toBe(dates.length);
  });

  test("van de lo más nuevo a lo más viejo", async () => {
    const pages = await readPages(String(PER_PAGE));
    const order = pages.flat().map(({ date, id }) => `${date},${id}`);

    expect(order).toHaveLength(dates.length);
    expect(order).toEqual(order.toSorted().toReversed());
  });
});

test("la página exacta no promete otra", async () => {
  await my.create(my.expense());

  const { movements, nextCursor } = await my.page({ limit: "1" });

  expect(movements).toHaveLength(1);
  expect(nextCursor).toBeNull();
});

test.each<[string, () => Record<string, string>, string[]]>([
  ["tipo", () => ({ type: "income" }), ["ingreso"]],
  ["categoría", () => ({ categoryId: my.food }), ["gasto"]],
  ["cuenta, también como destino", () => ({ accountId: my.cash }), ["traspaso", "ingreso"]],
  ["cuenta, también como origen", () => ({ accountId: my.bank }), ["traspaso", "gasto"]],
  ["fechas", () => ({ from: "2026-03-02", to: "2026-03-02" }), ["ingreso"]],
  ["varios a la vez", () => ({ accountId: my.cash, type: "transfer", from: "2026-03-04" }), []],
])("filtra por %s", async (_, queryOf, expected) => {
  await my.create(my.expense({ name: "gasto", date: "2026-03-01" }));
  await my.create(my.income({ name: "ingreso", date: "2026-03-02", accountId: my.cash }));
  await my.create(my.transfer({ name: "traspaso", date: "2026-03-03" }));

  const found = await my.names(queryOf());

  expect(found).toEqual(expected);
});

describe.each(["/movements", "/movements/totals"])("%s", (path) => {
  test.each([
    "cursor=x",
    "cursor=2026-01-01",
    "limit=0",
    "limit=101",
    "type=otro",
    "from=2026-02-30",
    "accountId=1",
    "desconocido=1",
    "type=income&type=expense",
  ])("rechaza ?%s", async (query) => {
    const res = await my.client.call("GET", `${path}?${query}`);

    expect(res).toMatchObject(failsWith(400, "invalid_request"));
  });
});
