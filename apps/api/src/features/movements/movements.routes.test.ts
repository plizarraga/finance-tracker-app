import { env } from "cloudflare:workers";
import {
  type AccountChange,
  addDays,
  type Movement,
  movementSchema,
  type MovementTotal,
} from "contract";
import type { ExpenseBody } from "contract/test";
import { beforeEach, describe, expect, test } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { failsWith } from "../../test/fails-with.ts";
import { createAccounts } from "../accounts/test/accounts.ts";
import { importMovements } from "./test/import-movements.ts";
import type { ImportedMovement } from "./test/imported-movement.factory.ts";
import { createLedger, type Ledger, OPENING } from "./test/ledger.ts";

const BEFORE = "2025-12-31";

let my: Ledger;
beforeEach(async () => {
  my = await createLedger(await signedInClient("ana"));
});

const names = (movements: Movement[]) => movements.map((m) => m.name);

describe("saldos", () => {
  test("cada tipo mueve el saldo de su cuenta", async () => {
    await my.create(my.expense());
    await my.create(my.income());
    await my.create(my.transfer());
    await my.create(my.adjustment());
    // 1,000.00 − 10.00 + 50.00 − 20.00 − 3.00
    expect(await my.balances()).toEqual({ Débito: 101_700, Efectivo: 22_000, Tarjeta: -30_000 });
  });

  test("en la tarjeta, comprar aumenta lo que se debe y pagar lo baja", async () => {
    await my.create(my.expense({ accountId: my.card, cents: 5_000 }));
    expect((await my.balances()).Tarjeta).toBe(-35_000);
    await my.create(my.transfer({ toAccountId: my.card, cents: 35_000 }));
    expect(await my.balances()).toEqual({ Débito: 65_000, Efectivo: 20_000, Tarjeta: 0 });
  });

  test("lo del mismo día de la apertura sí cuenta", async () => {
    expect((await my.create(my.expense({ date: OPENING }))).status).toBe(201);
    expect((await my.balances()).Débito).toBe(99_000);
  });
});

describe("historia anterior a la apertura", () => {
  const OLD = "11111111-1111-4111-8111-111111111111";
  let before: Record<string, number>;

  beforeEach(async () => {
    before = await my.balances();
    const { bank: accountId, cash: toAccountId, food: categoryId } = my;
    await importMovements(env.DB, my.client.userId, [
      { id: OLD, type: "expense", date: BEFORE, cents: 700, accountId, categoryId, name: "Viejo" },
      { type: "transfer", date: BEFORE, cents: 900, accountId, toAccountId },
      { type: "adjustment", date: BEFORE, cents: 50, accountId },
      { type: "expense", date: BEFORE, cents: 0, accountId, categoryId },
    ]);
  });

  test("importada no cambia ningún saldo, y sí aparece en la lista y en las sumas", async () => {
    expect(await my.balances()).toEqual(before);
    expect((await my.page()).movements).toHaveLength(4);
    expect(await my.totals({ type: "expense" })).toMatchObject([{ cents: 700, count: 2 }]);
  });

  test("no se crea, ni como origen ni como destino", async () => {
    const newer = await my.account("Nueva", { openingDate: "2026-06-01" });
    for (const body of [
      my.expense({ date: BEFORE }),
      my.transfer({ toAccountId: newer }),
      my.transfer({ accountId: newer, toAccountId: my.cash }),
    ]) {
      expect(await my.create(body)).toMatchObject(failsWith(422, "date_before_opening"));
    }
    expect(await my.balances()).toEqual({ ...before, Nueva: 0 });
  });

  test("no se edita ni se borra", async () => {
    for (const body of [
      my.expense(),
      my.expense({ date: BEFORE }),
      my.expense({ accountId: my.cash }),
    ]) {
      expect(await my.edit(OLD, body)).toMatchObject(failsWith(422, "movement_read_only"));
    }
    expect(await my.remove(OLD)).toMatchObject(failsWith(422, "movement_read_only"));
    expect(await my.balances()).toEqual(before);
    expect(names((await my.page({ q: "viejo" })).movements)).toEqual(["Viejo"]);
  });

  test("dice en español desde cuándo cuenta y qué ya no se puede", async () => {
    const res = await my.remove(OLD);
    expect(res.body.error?.message).toBe(
      "Este movimiento es anterior al 1 de enero de 2026, cuando empieza la cuenta «Débito»: ya no se puede cambiar ni borrar.",
    );
  });

  test("un movimiento vigente no se puede mandar a esa historia, por fecha ni por cuenta", async () => {
    const newer = await my.account("Nueva", { openingDate: "2026-06-01" });
    const { body } = await my.create(my.expense());
    const current = await my.balances();
    for (const change of [{ date: BEFORE }, { accountId: newer }]) {
      expect(await my.edit(body.id, my.expense(change))).toMatchObject(
        failsWith(422, "date_before_opening"),
      );
    }
    expect(await my.balances()).toEqual(current);
  });
});

describe("altas", () => {
  test("devuelve el movimiento completo", async () => {
    const res = await my.create(my.expense({ name: " Café ", note: "con Leo" }));
    expect(res.status).toBe(201);
    expect(movementSchema.parse(res.body)).toMatchObject({
      ...my.expense(),
      toAccountId: null,
      name: "Café",
      note: "con Leo",
      source: "app",
    });
  });

  test("repetir el mismo id con el mismo contenido devuelve el que ya estaba", async () => {
    const id = crypto.randomUUID();
    const first = await my.create(my.transfer({ id }));
    expect(await my.create(my.transfer({ id }))).toEqual({ status: 200, body: first.body });
    expect((await my.balances()).Efectivo).toBe(22_000);
  });

  test("dos altas a la vez con el mismo id dejan un solo movimiento", async () => {
    const body = my.expense({ id: crypto.randomUUID() });
    const replies = await Promise.all([my.create(body), my.create(body)]);
    expect(replies.map((r) => r.status).toSorted((a, b) => a - b)).toEqual([200, 201]);
    expect((await my.balances()).Débito).toBe(99_000);
  });

  test("repetirlo sigue valiendo aunque la cuenta se haya archivado después", async () => {
    const body = my.expense({ id: crypto.randomUUID() });
    await my.create(body);
    await my.client.call("POST", `/accounts/${my.bank}/archive`);
    expect((await my.create(body)).status).toBe(200);
  });

  test.each([{ cents: 2 }, { date: "2026-03-11" }, { name: "Otro" }, { note: "Otra" }])(
    "el mismo id con %o responde 409 y no cambia nada",
    async (change) => {
      const id = crypto.randomUUID();
      const { body } = await my.create(my.expense({ id }));
      expect(await my.create(my.expense({ id, ...change }))).toMatchObject(
        failsWith(409, "id_already_used"),
      );
      expect((await my.page()).movements).toEqual([body]);
    },
  );

  test("acepta mañana por la zona horaria, pero no más allá", async () => {
    const today = new Date().toISOString().slice(0, 10);
    expect((await my.create(my.expense({ date: addDays(today, 1) }))).status).toBe(201);
    const far = my.expense({ date: addDays(today, 3) });
    expect(await my.create(far)).toMatchObject(failsWith(422, "date_in_future"));
    const { body } = await my.create(my.expense());
    expect(await my.edit(body.id, far)).toMatchObject(failsWith(422, "date_in_future"));
  });

  test("una transferencia necesita dos cuentas distintas", async () => {
    expect(await my.create(my.transfer({ toAccountId: my.bank }))).toMatchObject(
      failsWith(422, "same_account"),
    );
  });

  test("la categoría tiene que ser del tipo del movimiento", async () => {
    expect(await my.create(my.expense({ categoryId: my.salary }))).toMatchObject(
      failsWith(422, "category_kind_mismatch"),
    );
  });

  test("rechaza cuentas y categorías que no existen, y lo que no es válido", async () => {
    const nothing = crypto.randomUUID();
    expect(await my.create(my.expense({ accountId: nothing }))).toMatchObject(
      failsWith(404, "account_not_found"),
    );
    expect(await my.create(my.transfer({ toAccountId: nothing }))).toMatchObject(
      failsWith(404, "account_not_found"),
    );
    expect(await my.create(my.expense({ categoryId: nothing }))).toMatchObject(
      failsWith(404, "category_not_found"),
    );
    expect(await my.create(my.expense({ cents: 0 }))).toMatchObject(
      failsWith(400, "invalid_request"),
    );
  });

  test("los errores dicen en español qué cuenta y qué hacer", async () => {
    const res = await my.client.call("POST", "/movements", my.expense({ date: BEFORE }));
    expect(res.body.error.message).toBe(
      "La cuenta «Débito» empieza el 1 de enero de 2026. Elige esa fecha o una posterior.",
    );
  });
});

describe("archivar", () => {
  test("una cuenta archivada no admite altas ni recibe movimientos editados", async () => {
    const { body } = await my.create(my.expense());
    await my.client.call("POST", `/accounts/${my.cash}/archive`);
    const archived = failsWith(422, "account_archived");
    expect(await my.create(my.expense({ accountId: my.cash }))).toMatchObject(archived);
    expect(await my.create(my.transfer())).toMatchObject(archived);
    expect(await my.edit(body.id, my.expense({ accountId: my.cash }))).toMatchObject(archived);
    await my.client.call("POST", `/accounts/${my.cash}/restore`);
    expect((await my.create(my.transfer())).status).toBe(201);
  });

  test("lo que ya tenía sigue en saldos y búsquedas, y se puede corregir", async () => {
    const { body } = await my.create(my.expense({ accountId: my.cash }));
    await my.client.call("POST", `/accounts/${my.cash}/archive`);
    await my.client.call("POST", `/categories/${my.food}/archive`);
    expect((await my.balances()).Efectivo).toBe(19_000);
    expect((await my.page({ q: "efectivo comida" })).movements).toEqual([body]);
    const fixed = await my.edit(body.id, my.expense({ accountId: my.cash, cents: 1_500 }));
    expect(fixed.status).toBe(200);
    expect((await my.balances()).Efectivo).toBe(18_500);
  });

  test("una categoría archivada no admite altas", async () => {
    await my.client.call("POST", `/categories/${my.food}/archive`);
    expect(await my.create(my.expense())).toMatchObject(failsWith(422, "category_archived"));
  });

  test("restaurar uno borrado vale aunque su cuenta y su categoría ya estén archivadas", async () => {
    const { body } = await my.create(my.expense({ accountId: my.cash }));
    await my.client.call("POST", `/accounts/${my.cash}/archive`);
    await my.client.call("POST", `/categories/${my.food}/archive`);
    expect((await my.remove(body.id)).status).toBe(204);
    const again = my.expense({ accountId: my.cash, id: body.id });
    expect(await my.create(again)).toMatchObject(failsWith(422, "account_archived"));
    expect(await my.create({ ...again, restore: true })).toMatchObject({
      status: 201,
      body: { id: body.id, accountId: my.cash, categoryId: my.food },
    });
    expect((await my.balances()).Efectivo).toBe(20_000 - 1_000);
  });

  test("restaurar no se salta las demás reglas", async () => {
    const restore = { restore: true };
    for (const [change, status, code] of [
      [{ accountId: crypto.randomUUID() }, 404, "account_not_found"],
      [{ categoryId: my.salary }, 422, "category_kind_mismatch"],
      [{ date: "2025-12-31" }, 422, "date_before_opening"],
    ] as const) {
      expect(await my.create(my.expense({ ...change, ...restore }))).toMatchObject(
        failsWith(status, code),
      );
    }
  });
});

describe("editar y borrar", () => {
  test("puede cambiar de tipo, cuenta y fecha", async () => {
    const { body } = await my.create(my.expense({ name: "Pago" }));
    const edited = await my.edit(body.id, my.transfer({ name: "Pago", date: "2026-04-01" }));
    expect(edited.status).toBe(200);
    expect(edited.body).toMatchObject({
      ...my.transfer(),
      id: body.id,
      date: "2026-04-01",
      categoryId: null,
      createdAt: body.createdAt,
    });
    expect(await my.balances()).toMatchObject({ Débito: 98_000, Efectivo: 22_000 });
    expect((await my.page({ q: "comida" })).movements).toEqual([]);
    expect((await my.page({ q: "transferencia efectivo" })).movements).toHaveLength(1);
  });

  test("editar uno que no existe responde 404", async () => {
    expect(await my.edit(crypto.randomUUID(), my.expense())).toMatchObject(
      failsWith(404, "movement_not_found"),
    );
  });

  test("borrar dos veces no es error, y crear con el mismo id lo deshace", async () => {
    const id = crypto.randomUUID();
    const body = my.expense({ id });
    await my.create(body);
    expect((await my.remove(id)).status).toBe(204);
    expect((await my.remove(id)).status).toBe(204);
    expect((await my.balances()).Débito).toBe(100_000);
    expect((await my.create(body)).status).toBe(201);
    expect((await my.balances()).Débito).toBe(99_000);
  });
});

describe("id en la URL", () => {
  test("en mayúsculas edita y borra el mismo movimiento", async () => {
    const id = "ABCDEF11-1111-4111-8111-111111111111";
    await my.create(my.expense({ id }));
    expect((await my.edit(id, my.expense({ cents: 2_000 }))).status).toBe(200);
    expect((await my.balances()).Débito).toBe(98_000);
    expect((await my.remove(id)).status).toBe(204);
    expect((await my.balances()).Débito).toBe(100_000);
  });

  test("si no es UUID responde 404, también al borrar", async () => {
    expect(await my.edit("no-es-uuid", my.expense())).toMatchObject(failsWith(404, "not_found"));
    expect(await my.remove("no-es-uuid")).toMatchObject(failsWith(404, "not_found"));
  });
});

describe("cambiar la fecha de apertura", () => {
  const FROM = "2026-03-01";
  const change = (id: string, input: AccountChange) => createAccounts(my.client).edit(id, input);
  const rejected = failsWith(422, "opening_date_has_movements");

  beforeEach(async () => {
    await change(my.bank, { openingDate: FROM });
  });

  test("no pasa a una fecha posterior si deja fuera movimientos vigentes", async () => {
    await my.create(my.expense({ date: "2026-03-10" }));
    expect(await change(my.bank, { openingDate: "2026-03-11" })).toMatchObject(rejected);
    expect((await my.balances()).Débito).toBe(99_000);
  });

  test("no pasa a una fecha anterior si mete movimientos del histórico", async () => {
    const { bank: accountId, food: categoryId } = my;
    await importMovements(env.DB, my.client.userId, [
      { type: "expense", date: "2026-02-10", cents: 700, accountId, categoryId },
    ]);
    expect(await change(my.bank, { openingDate: "2026-02-10" })).toMatchObject(rejected);
    expect((await my.balances()).Débito).toBe(100_000);
  });

  test("cuentan también las transferencias que recibe", async () => {
    await my.create(my.transfer({ date: "2026-03-10" }));
    expect(await change(my.cash, { openingDate: "2026-03-11" })).toMatchObject(rejected);
    expect((await my.balances()).Efectivo).toBe(22_000);
  });

  test("sin movimientos en medio sí se mueve, hasta el mismo día del primero", async () => {
    await my.create(my.expense({ date: "2026-03-10" }));
    for (const openingDate of ["2026-03-10", "2026-01-15", FROM]) {
      const res = await change(my.bank, { openingDate });
      expect(res).toMatchObject({ status: 200, body: { openingDate, balanceCents: 99_000 } });
    }
    await my.create(my.expense({ date: "2026-05-01", accountId: my.card }));
    expect((await change(my.bank, { openingDate: "2026-02-01" })).status).toBe(200);
  });

  test("el monto de apertura se puede corregir aunque haya movimientos", async () => {
    await my.create(my.expense());
    const res = await change(my.bank, { openingCents: 50_000, openingDate: FROM });
    expect(res).toMatchObject({ status: 200, body: { balanceCents: 49_000 } });
  });

  test("rechazado no aplica nada de lo que venía, y dice qué hacer", async () => {
    await my.create(my.expense({ name: "Compra" }));
    const before = await my.balances();
    const res = await change(my.bank, {
      name: "Nómina",
      openingCents: 1,
      openingDate: "2026-04-01",
    });
    expect(res).toMatchObject(rejected);
    expect(res.body.error?.message).toBe(
      "La cuenta «Débito» tiene movimientos desde el 1 de marzo de 2026 y antes del 1 de abril de 2026: cambiar su apertura alteraría el saldo. Elige una fecha que no deje movimientos en medio.",
    );
    expect(await my.balances()).toEqual(before);
    expect((await my.page({ q: "nomina" })).movements).toEqual([]);
    expect((await my.page({ q: "debito" })).movements).toHaveLength(1);
  });

  test("un nombre repetido se sigue distinguiendo", async () => {
    const res = await change(my.bank, { name: "Efectivo", openingDate: "2026-02-01" });
    expect(res).toMatchObject(failsWith(409, "account_name_taken"));
  });
});

describe("lista", () => {
  test("va de lo más nuevo a lo más viejo, por páginas, sin repetir ni saltar", async () => {
    const { bank: accountId, food: categoryId } = my;
    // 23 movimientos en 5 días: varias páginas cortan a mitad de un día.
    await importMovements(
      env.DB,
      my.client.userId,
      Array.from({ length: 23 }, (_, i) => ({
        type: "expense" as const,
        cents: 1,
        accountId,
        categoryId,
        date: `2026-02-0${(i % 5) + 1}`,
      })),
    );
    const seen: Movement[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const page = await my.page({ limit: "4", ...(cursor && { cursor }) });
      seen.push(...page.movements);
      cursor = page.nextCursor;
      pages++;
    } while (cursor);
    expect(pages).toBe(6);
    expect(new Set(seen.map((m) => m.id)).size).toBe(23);
    const order = seen.map((m) => `${m.date},${m.id}`);
    expect(order).toEqual(order.toSorted().toReversed());
  });

  test("la página exacta no promete otra", async () => {
    await my.create(my.expense());
    expect((await my.page({ limit: "1" })).nextCursor).toBeNull();
  });

  test("filtra por tipo, categoría, fechas y cuenta de origen o destino", async () => {
    await my.create(my.expense({ name: "gasto", date: "2026-03-01" }));
    await my.create(my.income({ name: "ingreso", date: "2026-03-02", accountId: my.cash }));
    await my.create(my.transfer({ name: "traspaso", date: "2026-03-03" }));
    const found = async (query: Record<string, string>) => names((await my.page(query)).movements);
    expect(await found({ type: "income" })).toEqual(["ingreso"]);
    expect(await found({ categoryId: my.food })).toEqual(["gasto"]);
    expect(await found({ accountId: my.cash })).toEqual(["traspaso", "ingreso"]);
    expect(await found({ accountId: my.bank })).toEqual(["traspaso", "gasto"]);
    expect(await found({ from: "2026-03-02", to: "2026-03-02" })).toEqual(["ingreso"]);
    expect(await found({ accountId: my.cash, type: "transfer", from: "2026-03-04" })).toEqual([]);
  });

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
    for (const path of ["/movements", "/movements/totals"]) {
      expect(await my.client.call("GET", `${path}?${query}`)).toMatchObject(
        failsWith(400, "invalid_request"),
      );
    }
  });
});

describe("búsqueda", () => {
  const found = async (q: string) => names((await my.page({ q })).movements);

  test("todas las palabras deben aparecer, sin importar acentos, orden ni campo", async () => {
    await my.create(my.expense({ name: "Panadería", note: "Pan de MUERTO" }));
    await my.create(my.expense({ name: "Pan", accountId: my.cash }));
    for (const q of ["panaderia", "muerto PANADERÍA", "débito  comida gasto muerto"]) {
      expect(await found(q)).toEqual(["Panadería"]);
    }
    expect(await found("pan")).toHaveLength(2);
    expect(await found("pan ingreso")).toEqual([]);
    expect(await found("  ")).toHaveLength(2);
  });

  test("cada palabra coincide solo al inicio de otra, en el texto y en las etiquetas", async () => {
    const bank = await my.account("Banco");
    const ai = await my.category("IA");
    const pantry = await my.category("Despensa");
    await my.create(my.expense({ name: "Farmacia", note: "gimnasia" }));
    await my.create(my.expense({ name: "Suscripción", categoryId: ai }));
    await my.create(my.expense({ name: "Leche", categoryId: pantry, accountId: bank }));
    expect(await found("ia")).toEqual(["Suscripción"]);
    expect(await found("desp ban")).toEqual(["Leche"]);
    // La primera palabra del nombre y la primera de las etiquetas.
    expect(await found("lech")).toEqual(["Leche"]);
    expect(await found("gast")).toHaveLength(3);

    await my.client.call("PATCH", `/categories/${pantry}`, { name: "Víveres (casa)" });
    await my.client.call("PATCH", `/accounts/${bank}`, { name: "Caja/Ahorro" });
    expect(await found("lech gast viv cas caj aho")).toEqual(["Leche"]);
    for (const q of ["desp", "ban", "veres", "horro"]) expect(await found(q)).toEqual([]);
  });

  test("la puntuación separa palabras, en lo guardado y en lo buscado", async () => {
    const cloud = await my.category("iCloud+");
    await my.create(my.expense({ name: "Uber (ida y vuelta)", note: "Uber/Didi" }));
    await my.create(my.expense({ name: "Bar, Café", categoryId: cloud }));
    for (const q of ["ida", "(ida)", "didi", "uber/didi", "vuelta)"]) {
      expect(await found(q)).toEqual(["Uber (ida y vuelta)"]);
    }
    for (const q of ["bar", "cafe", "bar,cafe", "icloud", "iCloud+"]) {
      expect(await found(q)).toEqual(["Bar, Café"]);
    }
    for (const q of ["%", "_", "\\", "¿? ..."]) expect(await found(q)).toHaveLength(2);
  });

  test("admite una palabra larga y muchas palabras", async () => {
    const long = "ñandú".repeat(15);
    await my.create(my.expense({ name: long }));
    expect(await found(long)).toEqual([long]);
    const many = "abcdefghijklmnopqrstuvwxyz0123456789!#$%&/()=?-_.:;<".split("").join(" ");
    expect(await found(many.slice(0, 100))).toEqual([]);
  });

  test("renombrar una cuenta o categoría actualiza lo que ya estaba", async () => {
    await my.create(my.expense({ name: "Compra", note: "débito" }));
    await my.create(my.transfer({ name: "Traspaso", accountId: my.cash, toAccountId: my.bank }));
    await my.client.call("PATCH", `/accounts/${my.bank}`, { name: "Nómina" });
    await my.client.call("PATCH", `/categories/${my.food}`, { name: "Súper" });
    expect((await found("nomina")).toSorted()).toEqual(["Compra", "Traspaso"]);
    expect(await found("super nomina")).toEqual(["Compra"]);
    expect(await found("comida")).toEqual([]);
    // Lo escrito en la nota no es una etiqueta: el renombre no lo toca.
    expect(await found("debito")).toEqual(["Compra"]);
  });

  test("un renombre rechazado no cambia las búsquedas", async () => {
    await my.create(my.expense({ name: "Compra" }));
    await my.client.call("PATCH", `/accounts/${my.bank}`, { name: "Efectivo" });
    expect(await found("debito")).toEqual(["Compra"]);
    expect(await found("efectivo")).toEqual([]);
  });
});

describe("sumatorias", () => {
  beforeEach(async () => {
    await my.create(my.expense({ cents: 100, date: "2026-01-10", name: "Uno" }));
    await my.create(my.expense({ cents: 201, date: "2026-02-10", accountId: my.cash }));
    await my.create(my.income({ cents: 1_000, date: "2026-02-11" }));
    await my.create(my.transfer({ cents: 400, date: "2026-02-12" }));
    await my.create(my.adjustment({ cents: -30, date: "2026-02-13" }));
    await my.create(my.adjustment({ cents: 10, date: "2026-02-14" }));
  });

  const total = (
    type: MovementTotal["type"],
    cents: number,
    count: number,
    averageCents: number,
  ): MovementTotal => ({
    type,
    cents,
    count,
    averageCents,
    key: null,
    toAccountId: null,
  });

  test("separa siempre por tipo; los ajustes nunca entran en gastos o ingresos", async () => {
    const totals = await my.totals({});
    expect(totals).toHaveLength(4);
    expect(totals).toEqual(
      expect.arrayContaining([
        total("expense", 301, 2, 151),
        total("income", 1_000, 1, 1_000),
        total("transfer", 400, 1, 400),
        total("adjustment", -20, 2, -10),
      ]),
    );
  });

  test("por mes", async () => {
    const totals = await my.totals({ groupBy: "month", type: "expense" });
    expect(totals).toHaveLength(2);
    expect(totals).toEqual(
      expect.arrayContaining([
        { ...total("expense", 100, 1, 100), key: "2026-01" },
        { ...total("expense", 201, 1, 201), key: "2026-02" },
      ]),
    );
  });

  test("por categoría", async () => {
    const totals = await my.totals({ groupBy: "category", from: "2026-02-01" });
    expect(totals).toHaveLength(4);
    expect(totals).toEqual(
      expect.arrayContaining([
        { ...total("expense", 201, 1, 201), key: my.food },
        { ...total("income", 1_000, 1, 1_000), key: my.salary },
        total("transfer", 400, 1, 400),
        total("adjustment", -20, 2, -10),
      ]),
    );
  });

  test("por cuenta, una transferencia cuenta una vez y dice hacia dónde fue", async () => {
    const totals = await my.totals({ groupBy: "account" });
    expect(totals).toHaveLength(5);
    expect(totals).toEqual(
      expect.arrayContaining([
        { ...total("expense", 100, 1, 100), key: my.bank },
        { ...total("expense", 201, 1, 201), key: my.cash },
        { ...total("income", 1_000, 1, 1_000), key: my.bank },
        { ...total("transfer", 400, 1, 400), key: my.bank, toAccountId: my.cash },
        { ...total("adjustment", -20, 2, -10), key: my.bank },
      ]),
    );
  });

  test("usa los mismos filtros que la lista", async () => {
    expect(await my.totals({ q: "uno gasto" })).toEqual([total("expense", 100, 1, 100)]);
    const totals = await my.totals({ accountId: my.cash });
    expect(totals).toHaveLength(2);
    expect(totals).toEqual(
      expect.arrayContaining([total("expense", 201, 1, 201), total("transfer", 400, 1, 400)]),
    );
    expect(await my.totals({ categoryId: my.salary })).toEqual([total("income", 1_000, 1, 1_000)]);
    expect(await my.totals({ from: "2027-01-01" })).toEqual([]);
  });
});

describe("dos personas", () => {
  test("ninguna ve, suma, edita, borra ni referencia lo de la otra", async () => {
    const { body } = await my.create(my.expense({ name: "Privado" }));
    const mine = await my.balances();
    const other = await createLedger(await signedInClient("beto"));

    expect((await other.page()).movements).toEqual([]);
    expect((await other.page({ accountId: my.bank })).movements).toEqual([]);
    expect(await other.totals({ categoryId: my.food })).toEqual([]);
    expect(await other.edit(body.id, other.expense())).toMatchObject(
      failsWith(404, "movement_not_found"),
    );
    expect((await other.remove(body.id)).status).toBe(204);

    // Idéntico a algo que no existe: no revela que es de alguien más.
    const reference = async (change: Partial<ExpenseBody>) =>
      (await other.create(other.expense(change))) as unknown;
    const nothing = crypto.randomUUID();
    expect(await reference({ accountId: my.bank })).toEqual(
      await reference({ accountId: nothing }),
    );
    expect(await reference({ categoryId: my.food })).toEqual(
      await reference({ categoryId: nothing }),
    );
    const own = await other.create(other.expense());
    expect(await other.edit(own.body.id, other.expense({ accountId: my.bank }))).toMatchObject(
      failsWith(404, "account_not_found"),
    );
    expect(await other.create(other.transfer({ toAccountId: my.cash }))).toMatchObject(
      failsWith(404, "account_not_found"),
    );

    // El mismo id sirve para los dos sin chocar.
    expect((await other.create(other.expense({ id: body.id }))).status).toBe(201);

    expect((await my.page()).movements).toEqual([body]);
    expect(await my.balances()).toEqual(mine);
  });

  test("la base tampoco deja referenciar lo de otra persona", async () => {
    const other = await createLedger(await signedInClient("beto"));
    const { bank: accountId, food: categoryId } = my;
    const row = { type: "expense" as const, date: "2026-03-01", cents: 1, accountId, categoryId };
    const insert = (change: Partial<ImportedMovement>) =>
      importMovements(env.DB, my.client.userId, [{ ...row, ...change }]);
    await expect(insert({ accountId: other.bank })).rejects.toThrow("FOREIGN KEY");
    await expect(insert({ categoryId: other.food })).rejects.toThrow("FOREIGN KEY");
    await expect(insert({})).resolves.toBeUndefined();
  });
});

describe("restricciones de la base", () => {
  test.each([
    ["transferencia sin destino", { type: "transfer", categoryId: null }, "to_account"],
    ["gasto con destino", { toAccountId: "cash" }, "to_account"],
    ["gasto sin categoría", { categoryId: null }, "category"],
    ["ajuste con categoría", { type: "adjustment" }, "category"],
    ["categoría de otro tipo", { type: "income" }, "FOREIGN KEY"],
    ["gasto negativo", { cents: -1 }, "cents"],
    ["ajuste de cero", { type: "adjustment", categoryId: null, cents: 0 }, "cents"],
    ["centavos con decimales", { cents: 1.5 }, "cents"],
    ["fecha que no existe", { date: "2026-02-30" }, "date"],
  ])("rechaza %s", async (_, change, message) => {
    const row = {
      type: "expense" as const,
      date: "2026-03-01",
      cents: 1,
      accountId: my.bank,
      categoryId: my.food,
      ...change,
    };
    if ("toAccountId" in row) row.toAccountId = my.cash;
    await expect(
      importMovements(env.DB, my.client.userId, [row as ImportedMovement]),
    ).rejects.toThrow(message);
  });

  test("una referencia de importación no entra dos veces", async () => {
    const { bank: accountId } = my;
    const row = { type: "adjustment" as const, date: BEFORE, cents: 1, accountId, importRef: "a1" };
    await expect(importMovements(env.DB, my.client.userId, [row, row])).rejects.toThrow("UNIQUE");
  });
});
