import { beforeEach, describe, expect, test } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { createLedger, type Ledger, OPENING, type Openings } from "./test/ledger.ts";
import { randomVersions, startRandomWalk, type Version } from "./test/random-movements.ts";

const OPENINGS: Openings = { Débito: 100_000, Efectivo: 20_000, Tarjeta: -30_000 };
const OPENINGS_SUM = OPENINGS.Débito + OPENINGS.Efectivo + OPENINGS.Tarjeta;

let my: Ledger;
beforeEach(async () => {
  my = await createLedger(await signedInClient("ana"), OPENINGS);
});

test("cada tipo mueve el saldo de su cuenta", async () => {
  await my.create(my.expense({ accountId: my.bank, cents: 1_000 }));
  await my.create(my.income({ accountId: my.bank, cents: 5_000 }));
  await my.create(my.transfer({ accountId: my.bank, toAccountId: my.cash, cents: 2_000 }));
  await my.create(my.adjustment({ accountId: my.bank, cents: -300 }));

  const balances = await my.balances();

  expect(balances).toEqual({
    Débito: OPENINGS.Débito - 1_000 + 5_000 - 2_000 - 300,
    Efectivo: OPENINGS.Efectivo + 2_000,
    Tarjeta: OPENINGS.Tarjeta,
  });
});

test("en la tarjeta, comprar aumenta lo que se debe", async () => {
  await my.create(my.expense({ accountId: my.card, cents: 5_000 }));

  const balances = await my.balances();

  expect(balances).toEqual({ ...OPENINGS, Tarjeta: OPENINGS.Tarjeta - 5_000 });
});

test("en la tarjeta, pagar baja lo que se debe", async () => {
  await my.create(my.transfer({ accountId: my.bank, toAccountId: my.card, cents: 30_000 }));

  const balances = await my.balances();

  expect(balances).toEqual({ ...OPENINGS, Débito: OPENINGS.Débito - 30_000, Tarjeta: 0 });
});

test("lo del mismo día de la apertura sí cuenta", async () => {
  const { status } = await my.create(my.expense({ date: OPENING, cents: 1_000 }));

  const balances = await my.balances();

  expect(status).toBe(201);
  expect(balances).toEqual({ ...OPENINGS, Débito: OPENINGS.Débito - 1_000 });
});

test.each([1, 2, 3])(
  "la suma de saldos solo cambia por gastos, ingresos y ajustes (semilla %i)",
  async (seed) => {
    const walk = startRandomWalk(my, seed);
    const opening = await walk.balancesSum();
    let expected = OPENINGS_SUM;

    for (let step = 0; step < 30; step++) {
      const { status, success, effect } = await walk.step();
      expected += effect;
      expect(status).toBe(success);
      expect(await walk.balancesSum()).toBe(expected);
    }

    expect(opening).toBe(OPENINGS_SUM);
  },
);

describe("la misma historia en dos libros", () => {
  const ID = "11111111-1111-4111-8111-111111111111";
  let other: Ledger;
  beforeEach(async () => {
    other = await createLedger(await signedInClient("beto"), OPENINGS);
  });

  /** En un libro la edita; en el otro la borra y la vuelve a crear. */
  const applyToBoth = async ({ bodyFor }: Version) => {
    const edited = await my.edit(ID, bodyFor(my));
    const removed = await other.remove(ID);
    const created = await other.create({ ...bodyFor(other), id: ID });
    return [edited.status, removed.status, created.status];
  };
  /** Los saldos, y qué encuentran la búsqueda de esa versión y la de la anterior. */
  const stateOf = async (ledger: Ledger, { q, oldName }: Version) => {
    const { movements } = await ledger.page({ q });
    return {
      balances: await ledger.balances(),
      found: movements.map((m) => m.id),
      old: await ledger.names({ q: oldName }),
    };
  };

  test("editar equivale a borrar y volver a crear", async () => {
    const [first, ...versions] = randomVersions(4, 26) as [Version, ...Version[]];
    await my.create({ ...first.bodyFor(my), id: ID });
    await other.create({ ...first.bodyFor(other), id: ID });

    for (const version of versions) {
      const statuses = await applyToBoth(version);
      const edited = await stateOf(my, version);
      expect(statuses).toEqual([200, 204, 201]);
      expect(edited).toMatchObject({ found: [ID], old: [] });
      expect(await stateOf(other, version)).toEqual(edited);
    }
  });
});
