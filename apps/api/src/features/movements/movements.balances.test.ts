import { MOVEMENT_TYPE_LABELS } from "contract";
import { expect, test } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { createLedger, type Ledger } from "./test/ledger.ts";

/** Generador con semilla: los datos son variados, pero una falla se puede repetir. */
function randomFrom(seed: number) {
  let state = seed;
  const next = (max: number) => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) & 0x7fffffff;
    return Math.floor((state / 0x80000000) * max);
  };
  return { next, pick: <T>(items: T[]) => items[next(items.length)] as T };
}
type Random = ReturnType<typeof randomFrom>;

/** Un movimiento cualquiera, sin ids: se arma igual para dos personas con las mismas cuentas. */
function randomPlan({ next, pick }: Random) {
  const type = pick(["expense", "income", "transfer", "adjustment"] as const);
  const from = next(3);
  return {
    type,
    from,
    to: (from + 1 + next(2)) % 3,
    cents: (1 + next(500_000)) * (type === "adjustment" ? pick([1, -1]) : 1),
    date: `2026-0${1 + next(9)}-${10 + next(19)}`,
  };
}
type Plan = ReturnType<typeof randomPlan>;

function toBody(my: Ledger, { type, from, to, cents, date }: Plan) {
  const accounts = [my.bank, my.cash, my.card];
  return my[type]({
    cents,
    date,
    accountId: accounts[from],
    ...(type === "transfer" && { toAccountId: accounts[to] }),
  });
}

const sum = (balances: Record<string, number>) =>
  Object.values(balances).reduce((total, cents) => total + cents, 0);
/** Lo que un movimiento le hace a la suma de todas las cuentas. */
const effect = ({ type, cents }: Plan) =>
  ({ expense: -cents, income: cents, transfer: 0, adjustment: cents })[type];

test.each([1, 2, 3])(
  "la suma de saldos solo cambia por gastos, ingresos y ajustes (semilla %i)",
  async (seed) => {
    const random = randomFrom(seed);
    const my = await createLedger(await signedInClient("ana"));
    const live: { id: string; plan: Plan }[] = [];
    let expected = 90_000;
    expect(sum(await my.balances())).toBe(expected);

    for (let step = 0; step < 30; step++) {
      const plan = randomPlan(random);
      const action = live.length < 3 ? 0 : random.next(4);
      if (action <= 1) {
        const { status, body } = await my.create(toBody(my, plan));
        expect(status).toBe(201);
        live.push({ id: body.id, plan });
        expected += effect(plan);
      } else {
        const target = random.pick(live);
        expected -= effect(target.plan);
        if (action === 2) {
          expect((await my.edit(target.id, toBody(my, plan))).status).toBe(200);
          target.plan = plan;
          expected += effect(plan);
        } else {
          expect((await my.remove(target.id)).status).toBe(204);
          live.splice(live.indexOf(target), 1);
        }
      }
      expect(sum(await my.balances())).toBe(expected);
    }
  },
);

test("editar equivale a borrar y volver a crear", async () => {
  const random = randomFrom(4);
  const edits = await createLedger(await signedInClient("ana"));
  const recreates = await createLedger(await signedInClient("beto"));
  const id = crypto.randomUUID();
  /** El nombre distingue cada versión; el tipo y la cuenta son las etiquetas que arma la base. */
  const version = (step: number) => {
    const plan = randomPlan(random);
    const account = ["Débito", "Efectivo", "Tarjeta"][plan.from];
    const name = `versión${step}`;
    return { plan, name, q: `${name} ${MOVEMENT_TYPE_LABELS[plan.type]} ${account}` };
  };
  const bodyOf = (my: Ledger, { plan, name }: ReturnType<typeof version>) => ({
    ...toBody(my, plan),
    name,
  });

  let old = version(0);
  await edits.create({ ...bodyOf(edits, old), id });
  await recreates.create({ ...bodyOf(recreates, old), id });
  for (let step = 1; step <= 25; step++) {
    const next = version(step);
    expect((await edits.edit(id, bodyOf(edits, next))).status).toBe(200);
    expect((await recreates.remove(id)).status).toBe(204);
    expect((await recreates.create({ ...bodyOf(recreates, next), id })).status).toBe(201);
    expect(await edits.balances()).toEqual(await recreates.balances());
    for (const my of [edits, recreates]) {
      expect((await my.page({ q: next.q })).movements.map((m) => m.id)).toEqual([id]);
      expect((await my.page({ q: old.name })).movements).toEqual([]);
    }
    old = next;
  }
});
