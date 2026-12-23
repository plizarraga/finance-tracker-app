import type { ExpenseBody } from "contract/test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { failsWith } from "../../test/fails-with.ts";
import { createLedger, type Ledger } from "../movements/test/ledger.ts";
import { createMarchCard, type MarchCard, NEXT_CUT, TODAY } from "./test/march-card.ts";

/** Antes del corte de marzo: le toca ese, y se puede pasar al de abril. */
const BOUGHT = "2026-03-14";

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

const purchase = (change: Partial<ExpenseBody> = {}) =>
  my.expense({ date: BOUGHT, cents: 400, accountId: my.card, ...change });
/** Una compra pasada al corte de abril y luego borrada. Devuelve su id. */
const removeMoved = async () => {
  const id = await card.buy(BOUGHT, 400);
  await card.movePurchases([id]);
  const { statementDate } = await card.movement(id);
  if (statementDate !== NEXT_CUT) throw new Error("No se pasó de corte la compra de prueba");
  await my.remove(id);
  return id;
};

describe("restaurar una compra pasada de corte", () => {
  test("vuelve en el corte en que estaba", async () => {
    const id = await removeMoved();

    const back = await my.create(purchase({ id, restore: true, statementDate: NEXT_CUT }));

    expect(back).toMatchObject({ status: 201, body: { statementDate: NEXT_CUT } });
    expect((await card.statement()).movedPurchases.map((moved) => moved.id)).toEqual([id]);
  });

  test("si mientras tanto cambió el día de corte, vuelve sin la excepción", async () => {
    const id = await removeMoved();
    await my.accounts.edit(my.card, { statementDay: 20 });

    const back = await my.create(purchase({ id, restore: true, statementDate: NEXT_CUT }));

    expect(back).toMatchObject({ status: 201, body: { statementDate: null } });
  });

  test.each([
    ["un alta normal", { statementDate: NEXT_CUT }],
    ["un corte anterior a la compra", { restore: true, statementDate: "2026-02-15" }],
  ])("no lo acepta %s", async (_, change) => {
    const res = await my.create(purchase(change));

    expect(res).toMatchObject(failsWith(400, "invalid_request"));
  });

  test.each<[string, () => Partial<ExpenseBody>]>([
    ["el que le toca por su fecha", () => ({ date: "2026-03-16", statementDate: NEXT_CUT })],
    ["uno que no es el siguiente al suyo", () => ({ date: "2026-02-14", statementDate: NEXT_CUT })],
    ["el de una cuenta sin cortes", () => ({ accountId: my.bank, statementDate: NEXT_CUT })],
    ["uno que no cae en el día de corte", () => ({ statementDate: "2026-04-10" })],
  ])("no guarda como excepción %s", async (_, changeOf) => {
    const back = await my.create(purchase({ restore: true, ...changeOf() }));

    expect(back).toMatchObject({ status: 201, body: { statementDate: null } });
  });
});
