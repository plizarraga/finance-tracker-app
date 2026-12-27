import { cardStatementSchema } from "contract";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { failsWith } from "../../test/fails-with.ts";
import { createLedger, type Ledger, type Openings } from "../movements/test/ledger.ts";
import {
  createMarchCard,
  CUT,
  DUE_DATE,
  type MarchCard,
  NEXT_CUT,
  TODAY,
} from "./test/march-card.ts";

const OPENINGS: Openings = { Débito: 100_000, Efectivo: 20_000, Tarjeta: -30_000 };
let my: Ledger;
let card: MarchCard;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T18:00:00Z`) });
  my = await createLedger(await signedInClient("ana"), OPENINGS);
  card = await createMarchCard(my);
});
afterEach(() => {
  vi.useRealTimers();
});

test("si coincide no hay nada que explicar", async () => {
  const { status, body } = await card.capture(30_000);

  expect(status).toBe(200);
  expect(cardStatementSchema.parse(body).captured).toEqual({
    bankCents: 30_000,
    dueDate: DUE_DATE,
    minimumCents: null,
    differenceCents: 0,
    candidates: [],
    suggestedIds: [],
  });
  expect(await card.statement()).toEqual(body);
});

describe("si la app tiene de más", () => {
  /** Lo que suma la app en el corte: lo que ya se debía y las cuatro compras hasta ese día. */
  const ASKED = 30_000 + 300 + 300 + 200 + 150;
  /** Compras alrededor del corte. La más vieja y la posterior no son cercanas. */
  const buyAround = async () => {
    await card.buy("2026-03-07", 300);
    const old = await card.buy("2026-03-08", 300);
    const near = await card.buy("2026-03-14", 200);
    const cut = await card.buy(CUT, 150);
    await card.buy("2026-03-16", 300);
    return { old, near, cut };
  };

  test("propone las compras cercanas que suman la diferencia", async () => {
    const { near, cut } = await buyAround();

    const { body } = await card.capture(ASKED - 200 - 150);

    expect(body.captured).toMatchObject({ differenceCents: -350, suggestedIds: [cut, near] });
  });

  test("son cercanas las de hasta siete días antes del corte", async () => {
    const { old, near, cut } = await buyAround();

    const { body } = await card.capture(ASKED - 350);

    expect(body.captured?.candidates.map(({ id }) => id)).toEqual([cut, near, old]);
  });

  test("al corregir lo que pide el banco, no propone nada si ninguna combinación lo suma", async () => {
    await buyAround();
    await card.prepareCaptured(ASKED - 350);

    const { body } = await card.capture(ASKED - 349);

    expect(body.captured?.differenceCents).toBe(-349);
    expect(body.captured?.candidates).toHaveLength(3);
    expect(body.captured?.suggestedIds).toEqual([]);
  });
});

test("si el banco tiene de más, solo dice la diferencia", async () => {
  await card.buy(CUT, 150);

  const { body } = await card.capture(30_000 + 150 + 850);

  expect(body.captured).toMatchObject({ differenceCents: 850, candidates: [], suggestedIds: [] });
});

test.each([
  ["un corte que aún recibe compras", NEXT_CUT, {}, "statement_not_finished"],
  ["una fecha que no es de corte", "2026-03-14", {}, "statement_not_found"],
  ["una fecha límite anterior", CUT, { dueDate: "2026-03-14" }, "due_date_before_statement"],
])("no acepta %s", async (_, date, change, code) => {
  const res = await card.capture(1, change, date);

  expect(res).toMatchObject(failsWith(422, code));
});

test("el mismo día del corte todavía no se compara", async () => {
  vi.setSystemTime(new Date(`${CUT}T18:00:00Z`));

  const res = await card.capture(30_000, { today: CUT });

  expect(res).toMatchObject(failsWith(422, "statement_not_finished"));
});

describe("el pago mínimo", () => {
  const minimum = async () => (await card.statement()).captured?.minimumCents;

  test("se guarda con el corte, se corrige y se quita", async () => {
    await card.prepareCaptured(30_000, { minimumCents: 1_500 });
    const saved = await minimum();
    await card.prepareCaptured(30_000, { minimumCents: 1_800 });
    const corrected = await minimum();
    await card.prepareCaptured(30_000, { minimumCents: null });
    const removed = await minimum();

    expect({ saved, corrected, removed }).toEqual({
      saved: 1_500,
      corrected: 1_800,
      removed: null,
    });
  });

  test.each([
    ["un centavo", 1],
    ["todo lo que pide el banco", 30_000],
  ])("puede ser %s", async (_, minimumCents) => {
    const { status, body } = await card.capture(30_000, { minimumCents });

    expect(status).toBe(200);
    expect(body.captured).toMatchObject({ minimumCents });
  });

  test.each([
    [
      "pasar de lo que pide el banco",
      30_000,
      30_001,
      "no puede pasar de lo que pide el banco: $300.00.",
    ],
    ["existir si el banco no pide nada", 0, 1, "Quítalo."],
    ["existir con saldo a favor", -500, 1, "Quítalo."],
  ])("no puede %s", async (_, bankCents, minimumCents, message) => {
    const res = await card.capture(bankCents, { minimumCents });

    expect(res).toMatchObject(failsWith(422, "minimum_over_statement"));
    expect(res.body).toMatchObject({ error: { message: expect.stringContaining(message) } });
    expect((await card.statement()).captured).toBeNull();
  });

  test("no puede ser de cero", async () => {
    const res = await card.capture(30_000, { minimumCents: 0 });

    expect(res).toMatchObject(failsWith(400, "invalid_request"));
  });

  test.each([
    ["conserva el que ya estaba", 25_000, 1_500],
    ["lo quita si pasa de lo que ahora pide el banco", 1_499, null],
  ])("una app de antes, que no lo manda, %s", async (_, bankCents, expected) => {
    await card.prepareCaptured(30_000, { minimumCents: 1_500 });

    const { status, body } = await card.capture(bankCents);

    expect(status).toBe(200);
    expect(body.captured).toMatchObject({ bankCents, minimumCents: expected });
  });
});
