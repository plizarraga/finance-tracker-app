import { MOVEMENT_TYPE_LABELS } from "contract";
import type { Ledger } from "./ledger.ts";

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

/** Lo que un movimiento le hace a la suma de todas las cuentas. */
const effectOf = ({ type, cents }: Plan) =>
  ({ expense: -cents, income: cents, transfer: 0, adjustment: cents })[type];

/**
 * Un recorrido al azar sobre un libro. Cada paso crea, edita o borra, y dice el estado que respondió la API, el que
 * se espera de esa acción y cuánto debe cambiar la suma de los saldos.
 */
export function startRandomWalk(my: Ledger, seed: number) {
  const random = randomFrom(seed);
  const live: { id: string; plan: Plan }[] = [];

  const create = async (plan: Plan) => {
    const { status, body } = await my.create(toBody(my, plan));
    live.push({ id: body.id, plan });
    return { status, success: 201, effect: effectOf(plan) };
  };
  const edit = async (target: (typeof live)[number], plan: Plan) => {
    const effect = effectOf(plan) - effectOf(target.plan);
    const { status } = await my.edit(target.id, toBody(my, plan));
    target.plan = plan;
    return { status, success: 200, effect };
  };
  const remove = async (target: (typeof live)[number]) => {
    const { status } = await my.remove(target.id);
    live.splice(live.indexOf(target), 1);
    return { status, success: 204, effect: -effectOf(target.plan) };
  };

  return {
    step() {
      const plan = randomPlan(random);
      const action = live.length < 3 ? 0 : random.next(4);
      if (action <= 1) return create(plan);
      const target = random.pick(live);
      return action === 2 ? edit(target, plan) : remove(target);
    },
    balancesSum: async () =>
      Object.values(await my.balances()).reduce((total, cents) => total + cents, 0),
  };
}

/**
 * Versiones al azar de un mismo movimiento. El nombre distingue cada una, y `q` la busca por él y por las etiquetas que
 * arma la base; `oldName` es el de la anterior.
 */
export function randomVersions(seed: number, count: number) {
  const random = randomFrom(seed);
  return Array.from({ length: count }, (_, step) => {
    const plan = randomPlan(random);
    const account = ["Débito", "Efectivo", "Tarjeta"][plan.from];
    const name = `versión${step}`;
    return {
      name,
      oldName: `versión${step - 1}`,
      q: `${name} ${MOVEMENT_TYPE_LABELS[plan.type]} ${account}`,
      bodyFor: (my: Ledger) => ({ ...toBody(my, plan), name }),
    };
  });
}
export type Version = ReturnType<typeof randomVersions>[number];
