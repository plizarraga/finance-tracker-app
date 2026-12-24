import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { auditedBy } from "../../test/audit-log.ts";
import { signedInClient } from "../../test/client.ts";
import { createLedger, type Ledger, type Openings } from "../movements/test/ledger.ts";
import { createMarchClosing, type MarchClosing, MONTH, TODAY } from "./test/march-closing.ts";

const OPENINGS: Openings = { Débito: 100_000, Efectivo: 20_000, Tarjeta: -30_000 };

let my: Ledger;
let march: MarchClosing;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T18:00:00Z`) });
  my = await createLedger(await signedInClient("ana"), OPENINGS);
  march = await createMarchClosing(my, 500_000);
});
afterEach(() => {
  vi.useRealTimers();
});

/** Una respuesta sobre Débito, que cuadra con 100,000 centavos. */
const answer = (answeredCents: number, change: Record<string, unknown> = {}) => ({
  month: MONTH,
  accountId: my.bank,
  answeredCents,
  answeredDate: TODAY,
  pendingIds: [],
  reconciled: true,
  reconciledDate: TODAY,
  ...change,
});
const OPEN = { closed: false, accounts: [] };
/** Lo que se guardó de cada cuenta al cerrar: el saldo que cuadró. */
const closed = () => ({
  closed: true,
  accounts: [
    { accountId: my.bank, closedCents: 100_000 },
    { accountId: my.cash, closedCents: 20_000 },
    { accountId: my.card, closedCents: -30_000 },
  ].toSorted((a, b) => (a.accountId < b.accountId ? -1 : 1)),
});

test("una respuesta deja una fila al darla y al corregirla, y ninguna por empezar el mes", async () => {
  const { added } = await auditedBy(my.client, async () => {
    await march.sendCheck(my.bank, 99_000);
    await march.sendCheck(my.bank, 100_000);
  });

  const base = { who: "person", id: `${MONTH}/${my.bank}` };
  const first = answer(99_000, { reconciled: false, reconciledDate: null });
  expect(added).toEqual([
    { ...base, what: "closing_answer.create", before: null, after: first },
    { ...base, what: "closing_answer.edit", before: first, after: answer(100_000) },
  ]);
});

test("cerrar y reabrir el mes dejan una fila cada uno, con los saldos que cuadraron", async () => {
  await march.reconcileAll();

  const { added } = await auditedBy(my.client, async () => {
    await march.close();
    await march.reopen();
  });

  const base = { who: "person", id: MONTH };
  expect(added).toEqual([
    { ...base, what: "month_closing.close", before: OPEN, after: closed() },
    { ...base, what: "month_closing.reopen", before: closed(), after: OPEN },
  ]);
});

describe("lo que no cambia nada no deja fila", () => {
  test("contestar lo mismo", async () => {
    await march.sendCheck(my.bank, 100_000);

    const { result, added } = await auditedBy(my.client, () => march.sendCheck(my.bank, 100_000));

    expect(result.status).toBe(200);
    expect(added).toEqual([]);
  });

  test("contestar con los mismos pendientes en otro orden", async () => {
    const first = (await my.create(my.expense({ accountId: my.bank }))).body.id;
    const second = (await my.create(my.expense({ accountId: my.bank }))).body.id;
    await march.sendCheck(my.bank, 100_000, { pendingIds: [first, second] });

    const { result, added } = await auditedBy(my.client, () =>
      march.sendCheck(my.bank, 100_000, { pendingIds: [second, first] }),
    );

    expect(result.status).toBe(200);
    expect(added).toEqual([]);
  });

  test("una respuesta sobre un mes cerrado", async () => {
    await march.closeAll();

    const { result, added } = await auditedBy(my.client, () => march.sendCheck(my.bank, 1));

    expect(result.status).toBe(422);
    expect(added).toEqual([]);
  });

  test("cerrar un mes que no cuadra", async () => {
    await march.sendCheck(my.bank, 100_000);

    const { result, added } = await auditedBy(my.client, () => march.close());

    expect(result.status).toBe(422);
    expect(added).toEqual([]);
  });

  test("cerrar uno ya cerrado", async () => {
    await march.closeAll();

    const { added } = await auditedBy(my.client, () => march.close());

    expect(added).toEqual([]);
  });

  test("reabrir uno abierto", async () => {
    await march.sendCheck(my.bank, 100_000);

    const { added } = await auditedBy(my.client, () => march.reopen());

    expect(added).toEqual([]);
  });
});
