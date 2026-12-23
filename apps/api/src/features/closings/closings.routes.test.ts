import {
  type Account,
  type AccountCheckResult,
  accountCheckResultSchema,
  type Closing,
  type ClosingHint,
  closingListSchema,
  closingSchema,
} from "contract";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { createLedger, type Ledger } from "../movements/test/ledger.ts";
import { createTemplates } from "../templates/test/templates.ts";

const TODAY = "2026-04-02";
const MONTH = "2026-03";
const LAST_DAY = "2026-03-31";

let my: Ledger;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T18:00:00Z`) });
  my = await createLedger(await signedInClient("ana"));
  await my.client.call("PUT", `/cards/${my.card}/limits/2026-01-01`, { cents: 100_000 });
});
afterEach(() => {
  vi.useRealTimers();
});

type Failure = { error: { code: string; message: string } };

const check = async (accountId: string, answeredCents: number, change: object = {}) => {
  const path = `/closings/${MONTH}/accounts/${accountId}`;
  const body = { today: TODAY, answeredCents, ...change };
  return my.client.call<AccountCheckResult>("PUT", path, body);
};
/** La comprobación, sin errores. */
const checked = async (...args: Parameters<typeof check>) =>
  accountCheckResultSchema.parse((await check(...args)).body);
const closing = async (month = MONTH) =>
  closingSchema.parse((await my.client.call("GET", `/closings/${month}`)).body);
const close = (month = MONTH, today = TODAY) =>
  my.client.call<Closing & Failure>("POST", `/closings/${month}/close`, { today });
const reopen = (month = MONTH) =>
  my.client.call<Closing & Failure>("POST", `/closings/${month}/reopen`);
const accounts = async () =>
  (await my.client.call<{ accounts: Account[] }>("GET", "/accounts")).body.accounts;
const reconciledDates = async () =>
  Object.fromEntries((await accounts()).map((a) => [a.name, a.lastReconciledDate]));

/** Cuadra las tres cuentas con su saldo actual. */
async function reconcileAll() {
  const { Débito = 0, Efectivo = 0, Tarjeta = 0 } = await my.balances();
  await check(my.bank, Débito);
  await check(my.cash, Efectivo);
  await check(my.card, 100_000 + Tarjeta);
}
async function closeAll() {
  await reconcileAll();
  const res = await close();
  expect(res.status).toBe(200);
  return closingSchema.parse(res.body);
}
const kinds = (hints: ClosingHint[]) => hints.map((h) => h.kind);

describe("comprobar una cuenta", () => {
  test("compara con el saldo de hoy, no con el del último día del mes", async () => {
    await my.create(my.expense({ date: "2026-04-01", cents: 1_000 }));
    expect(await checked(my.bank, 99_000)).toEqual({
      account: {
        accountId: my.bank,
        answeredCents: 99_000,
        answeredDate: TODAY,
        pendingIds: [],
        reconciledDate: TODAY,
        bankCents: 99_000,
        expectedCents: 99_000,
        differenceCents: 0,
      },
      hints: [],
    });
    expect(await reconciledDates()).toEqual({ Débito: TODAY, Efectivo: null, Tarjeta: null });
  });

  test("en crédito se responde el disponible, con el límite de ese día", async () => {
    await my.client.call("PUT", `/cards/${my.card}/limits/${TODAY}`, { cents: 120_000 });
    await my.client.call("PUT", `/cards/${my.card}/limits/2026-04-10`, { cents: 500_000 });
    expect((await checked(my.card, 89_000)).account).toMatchObject({
      bankCents: -31_000,
      expectedCents: -30_000,
      differenceCents: -1_000,
      reconciledDate: null,
    });
    expect((await checked(my.card, 90_000)).account.differenceCents).toBe(0);
  });

  test("sin límite capturado lo dice y no guarda nada", async () => {
    await my.client.call("DELETE", `/cards/${my.card}/limits/2026-01-01`);
    expect(await check(my.card, 1)).toMatchObject({
      status: 422,
      body: { error: { code: "credit_limit_missing" } },
    });
    const { body } = await my.client.call("GET", "/closings");
    expect(closingListSchema.parse(body).closings).toEqual([]);
  });

  test("lo que el banco aún no muestra no cuenta, y debe ser de la cuenta", async () => {
    const out = (await my.create(my.expense({ cents: 700 }))).body.id;
    const incoming = (
      await my.create(my.transfer({ accountId: my.cash, toAccountId: my.bank, cents: 200 }))
    ).body.id;
    const pendingIds = [out, incoming];
    expect((await checked(my.bank, 100_000, { pendingIds })).account).toMatchObject({
      pendingIds,
      expectedCents: 100_000,
      differenceCents: 0,
    });
    expect(await check(my.card, 70_000, { pendingIds: [out] })).toMatchObject({
      status: 422,
      body: { error: { code: "pending_not_in_account" } },
    });
    // Si después se borra, deja de restar.
    await my.remove(out);
    const row = (await closing()).accounts.find((a) => a.accountId === my.bank);
    expect(row).toMatchObject({ expectedCents: 100_000, differenceCents: 0 });
  });

  test("no deja comprobar un mes que no empieza ni una cuenta archivada", async () => {
    const path = `/closings/2026-05/accounts/${my.bank}`;
    expect(await my.client.call("PUT", path, { today: TODAY, answeredCents: 1 })).toMatchObject({
      body: { error: { code: "month_not_started" } },
    });
    await my.client.call("POST", `/accounts/${my.cash}/archive`);
    const archived = (await check(my.cash, 1)).body as unknown as Failure;
    expect(archived.error).toEqual({
      code: "account_archived",
      message:
        "La cuenta «Efectivo» está archivada y no entra en el cierre. Restáurala para comprobarla.",
    });
  });
});

describe("pistas", () => {
  test("posible repetido: sugiere quitar el segundo, a 3 días o menos", async () => {
    const first = (await my.create(my.expense({ date: "2026-03-10" }))).body.id;
    vi.advanceTimersByTime(1_000);
    const again = (await my.create(my.expense({ date: "2026-03-13" }))).body.id;
    const { account, hints } = await checked(my.bank, 99_000);
    expect(account.differenceCents).toBe(1_000);
    expect(kinds(hints)).toEqual(["duplicate", "in_transit", "in_transit"]);
    expect(hints[0]).toMatchObject({
      movements: [{ id: first }, { id: again }],
      action: { type: "delete", movementId: again },
    });
    await my.remove(again);
    expect((await checked(my.bank, 99_000)).account.differenceCents).toBe(0);
  });

  test("a 4 días, o si quitarlo no cuadra, no es repetido", async () => {
    await my.create(my.expense({ date: "2026-03-10" }));
    await my.create(my.expense({ date: "2026-03-14" }));
    expect(kinds((await checked(my.bank, 99_000)).hints)).toEqual(["in_transit", "in_transit"]);
    await my.create(my.expense({ date: "2026-03-14" }));
    expect((await checked(my.bank, 97_500)).hints).toEqual([]);
  });

  test("otra cuenta: al moverlo a esta, cuadra", async () => {
    const id = (await my.create(my.expense({ accountId: my.cash, cents: 640 }))).body.id;
    await my.create(my.income({ accountId: my.cash, cents: 640 }));
    const { hints } = await checked(my.bank, 99_360);
    expect(hints).toMatchObject([
      {
        kind: "other_account",
        movements: [{ id }],
        action: { type: "move", movementId: id, field: "accountId", accountId: my.bank },
      },
    ]);
    await my.edit(id, my.expense({ cents: 640 }));
    expect((await checked(my.bank, 99_360)).account.differenceCents).toBe(0);
  });

  test("un pago que llegó a otra cuenta cambia su destino", async () => {
    const id = (await my.create(my.transfer({ cents: 900, toAccountId: my.cash }))).body.id;
    expect((await checked(my.card, 70_900)).hints).toMatchObject([
      { action: { type: "move", movementId: id, field: "toAccountId", accountId: my.card } },
    ]);
  });

  test("en tránsito: marcarlo la cuadra", async () => {
    const id = (await my.create(my.expense({ cents: 640 }))).body.id;
    const { hints } = await checked(my.bank, 100_000);
    expect(hints).toMatchObject([
      { kind: "in_transit", action: { type: "mark_pending", movementId: id } },
    ]);
    expect((await checked(my.bank, 100_000, { pendingIds: [id] })).hints).toEqual([]);
  });

  test("busca desde la última vez que cuadró, también lo que se registró después", async () => {
    await my.create(my.expense({ date: "2026-02-10", cents: 640 }));
    expect((await checked(my.bank, 100_000)).hints).toEqual([]);
    await checked(my.bank, 99_360);
    vi.advanceTimersByTime(1_000);
    const late = (await my.create(my.expense({ date: "2026-02-20", cents: 640 }))).body.id;
    const { account, hints } = await checked(my.bank, 99_360);
    expect(account).toMatchObject({ differenceCents: 640, reconciledDate: TODAY });
    expect(hints).toMatchObject([{ kind: "in_transit", movements: [{ id: late }] }]);
  });
});

describe("rendimiento", () => {
  const investment = async () => {
    const id = await my.account("Inversión", { kind: "investment", earnsYield: true });
    const categoryId = await my.category("Rendimientos", "income");
    const earn = (date: string, cents: number) =>
      my.create(my.income({ accountId: id, categoryId, name: "Rendimiento mensual", date, cents }));
    return { id, categoryId, earn };
  };

  test("propone el ingreso con los datos del último, y no lo registra", async () => {
    const { id, categoryId, earn } = await investment();
    await earn("2026-01-31", 1_000);
    await earn("2026-02-28", 1_100);
    const { hints } = await checked(id, 3_000);
    expect(hints).toMatchObject([
      {
        kind: "yield",
        movements: [{ date: "2026-02-28" }],
        action: {
          type: "create_income",
          cents: 900,
          accountId: id,
          categoryId,
          name: "Rendimiento mensual",
          date: LAST_DAY,
        },
        usualCents: null,
        unusual: false,
      },
    ]);
    expect((await my.balances()).Inversión).toBe(2_100);
  });

  test("dice si se sale de lo normal", async () => {
    const { id, earn } = await investment();
    for (const [i, cents] of [1_000, 1_200, 1_100].entries()) {
      await earn(`2026-0${i + 1}-15`, cents);
    }
    const yieldOf = async (answered: number) => (await checked(id, answered)).hints.at(-1);
    expect(await yieldOf(4_500)).toMatchObject({ usualCents: 1_100, unusual: false });
    expect(await yieldOf(5_600)).toMatchObject({ unusual: true });
    expect(await yieldOf(3_700)).toMatchObject({ unusual: true });
  });

  test("los reconoce por nombre, nota o categoría, no por cómo se llama la cuenta", async () => {
    const change = { kind: "investment", earnsYield: true };
    const id = await my.account("Rendimientos BancoX", change);
    const plain = await my.category("Depósitos", "income");
    const yields = await my.category("RENDIMIENTO", "income");
    const add = async (date: string, input: object) =>
      (await my.create(my.income({ accountId: id, categoryId: plain, cents: 100, date, ...input })))
        .body.id;
    const last = async () => (await checked(id, 50_000)).hints.at(-1)?.movements.map((m) => m.id);
    await add("2026-03-20", { name: "Aportación" });
    await add("2026-03-21", { name: "Interesante" });
    expect(await last()).toEqual([]);
    const byNote = await add("2026-03-10", { name: "Abono", note: "INTERÉS de marzo" });
    expect(await last()).toEqual([byNote]);
    const byCategory = await add("2026-03-11", { name: "Abono", categoryId: yields });
    expect(await last()).toEqual([byCategory]);
    const byName = await add("2026-03-12", { name: "Rendimiento: BancoX" });
    expect(await last()).toEqual([byName]);
  });

  test("solo si la cuenta da rendimientos y el banco tiene de más", async () => {
    const { id } = await investment();
    expect((await checked(id, 500)).hints).toMatchObject([
      { kind: "yield", movements: [], action: { categoryId: null, name: "Rendimiento" } },
    ]);
    expect((await checked(id, -500)).hints).toEqual([]);
    expect((await checked(my.bank, 100_500)).hints).toEqual([]);
  });
});

describe("cerrar", () => {
  test("a medias se conserva; falta cuadrar las demás", async () => {
    await check(my.bank, 100_000);
    expect((await closing()).accounts).toMatchObject([
      { accountId: my.bank, differenceCents: 0 },
      { accountId: my.cash, answeredCents: null, bankCents: null, differenceCents: null },
      { accountId: my.card, answeredCents: null },
    ]);
    const res = await close();
    expect(res).toMatchObject({
      status: 422,
      body: { error: { code: "accounts_not_reconciled" } },
    });
    expect(res.body.error.message).toContain("Efectivo, Tarjeta");
    expect(res.body.error.message).not.toContain("Débito");
  });

  test("lo que cuadró y luego se movió ya no cuadra", async () => {
    await reconcileAll();
    const { body } = await my.create(my.expense());
    const res = await close();
    expect(res.body.error.message).toContain("Débito");
    expect((await closing()).accounts[0]).toMatchObject({
      differenceCents: 1_000,
      reconciledDate: TODAY,
    });
    await my.remove(body.id);
    expect((await close()).status).toBe(200);
  });

  test("las archivadas no hacen falta", async () => {
    await my.client.call("POST", `/accounts/${my.cash}/archive`);
    await check(my.bank, 100_000);
    await check(my.card, 70_000);
    expect((await close()).status).toBe(200);
    expect((await closing()).accounts).toHaveLength(2);
  });

  test("cerrado, muestra lo que cuadró aunque el saldo siga cambiando", async () => {
    const closed = await closeAll();
    expect(closed.closedAt).toBe(Date.now());
    await my.create(my.expense({ date: "2026-04-01" }));
    expect(await closing()).toEqual(closed);
    expect((await close()).body).toEqual(closed);
    expect(await check(my.bank, 1)).toMatchObject({ body: { error: { code: "month_closed" } } });
  });

  test("una cuenta que no cuadraba y se archivó no aparece, aunque después se restaure", async () => {
    await check(my.cash, 1);
    await my.client.call("POST", `/accounts/${my.cash}/archive`);
    await check(my.bank, 100_000);
    await check(my.card, 70_000);
    const closed = closingSchema.parse((await close()).body);
    expect(closed.accounts).toHaveLength(2);
    await my.client.call("POST", `/accounts/${my.cash}/restore`);
    expect((await accounts()).find((x) => x.id === my.cash)?.archived).toBe(false);
    expect(await closing()).toEqual(closed);
    // Archivar después una que sí cuadró tampoco la quita.
    await my.client.call("POST", `/accounts/${my.bank}/archive`);
    expect(await closing()).toEqual(closed);
  });

  test("corregir o quitar el límite no cambia un mes cerrado; al reabrir, sí cuenta", async () => {
    const closed = await closeAll();
    const limit = `/cards/${my.card}/limits/2026-01-01`;
    await my.client.call("PUT", limit, { cents: 120_000 });
    expect(await closing()).toEqual(closed);
    await my.client.call("DELETE", limit);
    expect(await closing()).toEqual(closed);
    await my.client.call("PUT", limit, { cents: 120_000 });
    await reopen();
    expect((await closing()).accounts.find((a) => a.accountId === my.card)).toMatchObject({
      bankCents: -50_000,
      expectedCents: -30_000,
    });
    expect((await close()).body.error.code).toBe("accounts_not_reconciled");
  });

  test("no cierra un mes sin terminar ni uno anterior al último cerrado", async () => {
    expect((await close("2026-04")).body.error.code).toBe("month_not_finished");
    await closeAll();
    expect((await close("2026-02")).body.error.code).toBe("later_month_closed");
  });
});

describe("mes cerrado", () => {
  test("no deja crear, cambiar ni borrar, ni mover hacia o desde ahí", async () => {
    const before = (await my.create(my.expense({ date: LAST_DAY }))).body.id;
    const older = (await my.create(my.expense({ date: "2026-01-05" }))).body.id;
    const after = (await my.create(my.expense({ date: "2026-04-01" }))).body.id;
    await closeAll();
    const blocked = { status: 422, body: { error: { code: "month_closed" } } };
    const res = await my.create(my.expense({ date: LAST_DAY }));
    expect(res).toMatchObject(blocked);
    expect((res.body as unknown as Failure).error.message).toBe(
      "Marzo de 2026 está cerrado, con todo lo anterior. Para cambiar algo de esas fechas, reabre primero ese mes.",
    );
    expect(await my.edit(before, my.expense({ date: LAST_DAY, note: "x" }))).toMatchObject(blocked);
    expect(await my.edit(before, my.expense({ date: "2026-04-01" }))).toMatchObject(blocked);
    expect(await my.edit(after, my.expense({ date: LAST_DAY }))).toMatchObject(blocked);
    expect(await my.remove(before)).toMatchObject(blocked);
    expect(await my.remove(older)).toMatchObject(blocked);
    expect((await my.edit(after, my.expense({ date: "2026-04-02" }))).status).toBe(200);
    expect((await my.create(my.expense({ date: "2026-04-01" }))).status).toBe(201);
  });

  test("tampoco con plantilla, que no avanza; borrar no la regresa", async () => {
    const templates = createTemplates(my);
    const { body: template } = await templates.create(templates.monthly("2026-02-28"));
    const use = templates.use(template.id, "2026-02-28");
    const saved = await my.create(use);
    expect(saved.status).toBe(201);
    await closeAll();
    // Repetir un alta que ya se había guardado sigue sin ser error.
    expect((await my.create(use)).status).toBe(200);
    expect((await my.remove(use.id)).status).toBe(422);
    const next = templates.use(template.id, "2026-03-28");
    expect(await my.create({ ...next, date: "2026-03-28" })).toMatchObject({ status: 422 });
    expect(await templates.list()).toMatchObject([{ nextDate: "2026-03-28" }]);
  });

  test("la apertura de una cuenta tampoco cambia; lo demás sí", async () => {
    await closeAll();
    const patch = (body: object) => my.client.call("PATCH", `/accounts/${my.bank}`, body);
    for (const change of [{ openingCents: 1 }, { openingDate: "2025-12-31" }]) {
      expect(await patch(change)).toMatchObject({ body: { error: { code: "month_closed" } } });
    }
    const same = { name: "Otro", openingCents: 100_000, openingDate: "2026-01-01" };
    expect((await patch(same)).status).toBe(200);
    const account = { name: "Nueva", kind: "cash", openingCents: 5, openingDate: LAST_DAY };
    const create = (body: object) => my.client.call("POST", "/accounts", body);
    expect(await create(account)).toMatchObject({ body: { error: { code: "month_closed" } } });
    expect((await create({ ...account, openingDate: "2026-04-01" })).status).toBe(201);
  });

  test("sí deja pasar una compra a otro corte", async () => {
    await my.client.call("PATCH", `/accounts/${my.card}`, { statementDay: 15 });
    const purchase = my.expense({ accountId: my.card, date: "2026-03-15" });
    const { id } = (await my.create(purchase)).body;
    await closeAll();
    const path = `/cards/${my.card}/statements/2026-03-15/purchases`;
    const { status } = await my.client.call("POST", path, { movementIds: [id], to: "next" });
    expect(status).toBe(200);
  });

  test("reabrir: solo el último, y conserva lo capturado", async () => {
    vi.setSystemTime(new Date("2026-03-02T18:00:00Z"));
    for (const [id, answeredCents] of [
      [my.bank, 100_000],
      [my.cash, 20_000],
      [my.card, 70_000],
    ]) {
      const path = `/closings/2026-02/accounts/${id}`;
      await my.client.call("PUT", path, { today: "2026-03-02", answeredCents });
    }
    expect((await close("2026-02", "2026-03-02")).status).toBe(200);
    vi.setSystemTime(new Date(`${TODAY}T18:00:00Z`));
    const closed = await closeAll();

    const early = await reopen("2026-02");
    expect(early).toMatchObject({ status: 422, body: { error: { code: "later_month_closed" } } });
    expect(early.body.error.message).toContain("Marzo de 2026");
    expect((await reopen()).body).toEqual({ ...closed, closedAt: null });
    expect((await reopen()).status).toBe(200);
    expect((await my.create(my.expense())).status).toBe(201);
    expect((await my.create(my.expense({ date: "2026-02-28" }))).status).toBe(422);
    expect((await reopen("2026-02")).status).toBe(200);
    expect(await reopen("2025-01")).toMatchObject({ status: 404 });
    const list = closingListSchema.parse((await my.client.call("GET", "/closings")).body);
    expect(list.closings).toEqual([
      { month: MONTH, closedAt: null },
      { month: "2026-02", closedAt: null },
    ]);
  });
});

test("nada de esto alcanza lo de otra persona", async () => {
  const beto = await createLedger(await signedInClient("beto"));
  const { id } = (await my.create(my.expense({ cents: 640 }))).body;
  await reconcileAll();

  const path = `/closings/${MONTH}/accounts`;
  const body = { today: TODAY, answeredCents: 100_000 };
  expect((await beto.client.call("PUT", `${path}/${my.bank}`, body)).status).toBe(404);
  const pending = { ...body, pendingIds: [id] };
  expect((await beto.client.call("PUT", `${path}/${beto.bank}`, pending)).status).toBe(422);
  expect((await beto.client.call("GET", "/closings")).body).toEqual({ closings: [] });
  const theirs = closingSchema.parse((await beto.client.call("GET", `/closings/${MONTH}`)).body);
  expect(theirs.accounts.map((a) => a.answeredCents)).toEqual([null, null, null]);
  expect((await beto.client.call("POST", `/closings/${MONTH}/reopen`)).status).toBe(404);
  const attempt = await beto.client.call("POST", `/closings/${MONTH}/close`, { today: TODAY });
  expect(attempt.status).toBe(422);

  // Las pistas de beto no ven el gasto de ana, y el mes que ella cierra no lo frena a él.
  const own = await beto.client.call<AccountCheckResult>("PUT", `${path}/${beto.bank}`, {
    ...body,
    answeredCents: 99_360,
  });
  expect(own.body.hints).toEqual([]);
  expect((await close()).status).toBe(200);
  expect((await beto.create(beto.expense())).status).toBe(201);
});
