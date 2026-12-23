import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import type { TestClient } from "../../test/client.ts";
import { failsWith } from "../../test/fails-with.ts";
import { createLedger, type Ledger } from "../movements/test/ledger.ts";
import { createMarchCard, CUT, DUE_DATE, type MarchCard, TODAY } from "./test/march-card.ts";

let ana: Ledger;
let beto: Ledger;
let card: MarchCard;
/** Una compra de ana que entró en el corte de marzo. */
let purchaseId: string;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T18:00:00Z`) });
  ana = await createLedger(await signedInClient("ana"));
  beto = await createLedger(await signedInClient("beto"));
  card = await createMarchCard(ana);
  purchaseId = await card.buy("2026-03-14", 400);
});
afterEach(() => {
  vi.useRealTimers();
});

type Call = (client: TestClient, accountId: string) => ReturnType<TestClient["call"]>;
/** Todo lo que se puede pedir de una tarjeta. */
const CALLS: [string, Call][] = [
  ["ver la tarjeta", ({ call }, id) => call("GET", `/cards/${id}?today=${TODAY}`)],
  ["poner un límite", ({ call }, id) => call("PUT", `/cards/${id}/limits/${CUT}`, { cents: 1 })],
  ["quitar un límite", ({ call }, id) => call("DELETE", `/cards/${id}/limits/${CUT}`)],
  [
    "comparar un corte",
    ({ call }, id) => {
      const capture = { today: TODAY, bankCents: 1, dueDate: DUE_DATE };
      return call("PUT", `/cards/${id}/statements/${CUT}`, capture);
    },
  ],
  [
    "pasar compras de corte",
    ({ call }, id) => {
      const move = { movementIds: [purchaseId], to: "next" };
      return call("POST", `/cards/${id}/statements/${CUT}/purchases`, move);
    },
  ],
];

/** La tarjeta de ana como estaba: sin límites, sin comparar y sin compras pasadas de corte. */
const UNTOUCHED = {
  limits: [],
  currentStatement: { movedPurchases: [], captured: null },
};

test.each(CALLS)("no se puede %s de otra persona", async (_, send) => {
  const res = await send(beto.client, ana.card);

  expect(res).toMatchObject(failsWith(404, "account_not_found"));
  expect(await card.get()).toMatchObject(UNTOUCHED);
});

test.each(CALLS)("no se puede %s en una cuenta que no es de crédito", async (_, send) => {
  const res = await send(ana.client, ana.bank);

  expect(res).toMatchObject(failsWith(422, "not_a_credit_card"));
  expect(await card.get()).toMatchObject(UNTOUCHED);
});

test("con su propia tarjeta tampoco alcanza la compra de otra persona", async () => {
  const betoCard = await createMarchCard(beto);

  const res = await betoCard.movePurchases([purchaseId]);

  expect(res).toMatchObject(failsWith(422, "purchases_not_in_statement"));
  expect((await card.statement()).movedPurchases).toEqual([]);
});
