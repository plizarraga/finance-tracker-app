import { buildStatementCapture } from "contract/test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { auditedBy } from "../../test/audit-log.ts";
import { signedInClient } from "../../test/client.ts";
import { createLedger, type Ledger } from "../movements/test/ledger.ts";
import { createCards } from "./test/cards.ts";
import {
  createMarchCard,
  CUT,
  DUE_DATE,
  type MarchCard,
  NEXT_CUT,
  TODAY,
} from "./test/march-card.ts";

const BOUGHT = "2026-03-14";
const FROM = "2026-01-01";

let my: Ledger;
let card: MarchCard;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T18:00:00Z`) });
  my = await createLedger(await signedInClient("ana"));
  card = await createMarchCard(my);
});
afterEach(() => {
  vi.useRealTimers();
});

const limit = (cents: number) => ({ accountId: my.card, fromDate: FROM, cents });
const statement = (bankCents: number, minimumCents: number | null = null) => ({
  accountId: my.card,
  statementDate: CUT,
  bankCents,
  dueDate: DUE_DATE,
  minimumCents,
});

test("un límite deja una fila al ponerlo, al corregirlo y al quitarlo", async () => {
  const { added } = await auditedBy(my.client, async () => {
    await card.setLimit(FROM, 500_000);
    await card.setLimit(FROM, 600_000);
    await card.removeLimit(FROM);
  });

  const base = { who: "person", id: `${my.card}/${FROM}` };
  expect(added).toEqual([
    { ...base, what: "credit_limit.create", before: null, after: limit(500_000) },
    { ...base, what: "credit_limit.edit", before: limit(500_000), after: limit(600_000) },
    { ...base, what: "credit_limit.delete", before: limit(600_000), after: null },
  ]);
});

test("un corte deja una fila al compararlo y al corregirlo", async () => {
  const { added } = await auditedBy(my.client, async () => {
    await card.prepareCaptured(30_000);
    await card.prepareCaptured(31_000);
  });

  const base = { who: "person", id: `${my.card}/${CUT}` };
  expect(added).toEqual([
    { ...base, what: "card_statement.create", before: null, after: statement(30_000) },
    { ...base, what: "card_statement.edit", before: statement(30_000), after: statement(31_000) },
  ]);
});

test("el pago mínimo queda en la bitácora, y volver a capturar lo de antes lo regresa", async () => {
  await card.prepareCaptured(30_000, { minimumCents: 1_500 });

  const { added } = await auditedBy(my.client, async () => {
    await card.prepareCaptured(1_000, { minimumCents: null });
    await card.prepareCaptured(30_000, { minimumCents: 1_500 });
  });

  expect(added).toMatchObject([
    { before: statement(30_000, 1_500), after: statement(1_000) },
    { before: statement(1_000), after: statement(30_000, 1_500) },
  ]);
  expect((await card.statement()).captured).toMatchObject({
    bankCents: 30_000,
    minimumCents: 1_500,
  });
});

test("mover compras de corte deja una fila por cada una", async () => {
  const ids = [await card.buy(BOUGHT, 400), await card.buy(BOUGHT, 500)];

  const { added } = await auditedBy(my.client, () => card.movePurchases(ids));

  const moved = (id: string) =>
    expect.objectContaining({
      who: "person",
      what: "movement.move_statement",
      id,
      before: expect.objectContaining({ statementDate: null }),
      after: expect.objectContaining({ statementDate: NEXT_CUT }),
    });
  expect(added).toHaveLength(2);
  expect(added).toEqual(expect.arrayContaining(ids.map(moved)));
});

describe("lo que no cambia nada no deja fila", () => {
  test("guardar el mismo límite", async () => {
    await card.setLimit(FROM, 500_000);

    const { result, added } = await auditedBy(my.client, () => card.setLimit(FROM, 500_000));

    expect(result.status).toBe(200);
    expect(added).toEqual([]);
  });

  test.each([
    {
      write: "ponerle un límite",
      run: () => createCards(my.client).setLimit(my.bank, FROM, 500_000),
    },
    {
      write: "comparar un corte",
      run: () =>
        createCards(my.client).capture(
          my.bank,
          CUT,
          buildStatementCapture({ today: TODAY, dueDate: DUE_DATE }),
        ),
    },
  ])("$write a una cuenta que no es de crédito", async ({ run }) => {
    const { result, added } = await auditedBy<{ status: number }>(my.client, run);

    expect(result.status).toBe(422);
    expect(added).toEqual([]);
  });

  test("quitar un límite que no está", async () => {
    const { result, added } = await auditedBy(my.client, () => card.removeLimit(FROM));

    expect(result.status).toBe(200);
    expect(added).toEqual([]);
  });

  test("capturar el mismo corte", async () => {
    await card.prepareCaptured(30_000);

    const { result, added } = await auditedBy(my.client, () => card.capture(30_000));

    expect(result.status).toBe(200);
    expect(added).toEqual([]);
  });

  test("un pago mínimo que no se acepta", async () => {
    const { result, added } = await auditedBy(my.client, () =>
      card.capture(30_000, { minimumCents: 30_001 }),
    );

    expect(result.status).toBe(422);
    expect(added).toEqual([]);
  });

  test("mover otra vez las mismas compras", async () => {
    const id = await card.buy(BOUGHT, 400);
    await card.movePurchases([id]);

    const { result, added } = await auditedBy(my.client, () => card.movePurchases([id]));

    expect(result.status).toBe(200);
    expect(added).toEqual([]);
  });

  test("un grupo de compras que se rechaza por una de ellas", async () => {
    const id = await card.buy(BOUGHT, 400);
    const elsewhere = await my.create(my.expense());

    const { result, added } = await auditedBy(my.client, () =>
      card.movePurchases([id, elsewhere.body.id]),
    );

    expect(result.status).toBe(422);
    expect(added).toEqual([]);
  });
});
