import type { Movement } from "contract";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { failsWith } from "../../test/fails-with.ts";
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
    await Promise.all(dates.map((date) => my.create(my.expense({ date }))));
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
    const order = pages.flat().map(({ date }) => date);

    expect(order).toEqual(dates.toSorted().toReversed());
  });
});

describe("los del mismo día", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** Registra a esa hora. El `id` va en contra de la hora, para que no sea lo que decide. */
  const createAt = (hour: number, idStart: string) => {
    vi.setSystemTime(new Date(`2026-02-03T${hour}:00:00Z`));
    const id = `${idStart}0000000-0000-4000-8000-000000000000`;
    return my.create(my.expense({ id, name: `a las ${hour}`, date: "2026-02-03" }));
  };

  test.each(["50", "1"])(
    "van del último registrado al primero, de a %s por página",
    async (limit) => {
      await createAt(10, "f");
      await createAt(11, "8");
      await createAt(12, "1");

      const pages = await readPages(limit);

      expect(pages.flat().map(({ name }) => name)).toEqual(["a las 12", "a las 11", "a las 10"]);
    },
  );

  test("editar uno no lo cambia de lugar", async () => {
    const { body } = await createAt(10, "f");
    await createAt(11, "1");
    vi.setSystemTime(new Date("2026-02-03T12:00:00Z"));
    await my.edit(body.id, my.expense({ name: "editado", date: "2026-02-03" }));

    const names = await my.names();

    expect(names).toEqual(["a las 11", "editado"]);
  });

  test("a la misma hora, las páginas no repiten ni saltan ninguno", async () => {
    await createAt(10, "1");
    await createAt(10, "f");
    await createAt(10, "8");

    const pages = await readPages("1");

    expect(pages.flat().map(({ id }) => id.charAt(0))).toEqual(["f", "8", "1"]);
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
  await my.create(my.expense({ name: "gasto", date: "2026-03-01", accountId: my.bank }));
  await my.create(my.income({ name: "ingreso", date: "2026-03-02", accountId: my.cash }));
  await my.create(
    my.transfer({ name: "traspaso", date: "2026-03-03", accountId: my.bank, toAccountId: my.cash }),
  );

  const found = await my.names(queryOf());

  expect(found).toEqual(expected);
});

describe.each(["/movements", "/movements/totals"])("%s", (path) => {
  test.each([
    "cursor=x",
    "cursor=2026-01-01",
    "cursor=2026-01-01,00000000-0000-4000-8000-000000000000",
    "cursor=2026-01-01,x,00000000-0000-4000-8000-000000000000",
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
