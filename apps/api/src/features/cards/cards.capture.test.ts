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
  ["un corte que todavía recibe compras", NEXT_CUT, {}, "statement_not_finished"],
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
