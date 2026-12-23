import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { recorderOf } from "../mcp/test/recorder.ts";
import { createLedger, type Ledger, type Openings } from "../movements/test/ledger.ts";
import { createMarchClosing, type MarchClosing, TODAY } from "./test/march-closing.ts";

const OPENINGS: Openings = { Débito: 100_000, Efectivo: 20_000, Tarjeta: -30_000 };
const LIMIT = 100_000;

let my: Ledger;
let march: MarchClosing;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T18:00:00Z`) });
  my = await createLedger(await signedInClient("ana"), OPENINGS);
  march = await createMarchClosing(my, LIMIT);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("posible repetido", () => {
  /** Dos gastos iguales a 3 días; el segundo se registra después. */
  const createTwice = async () => {
    const first = await my.create(my.expense({ date: "2026-03-10", cents: 1_000 }));
    vi.advanceTimersByTime(1_000);
    const again = await my.create(my.expense({ date: "2026-03-13", cents: 1_000 }));
    return { first: first.body.id, again: again.body.id };
  };

  test("a 3 días o menos, sugiere quitar el segundo antes que lo demás", async () => {
    const { first, again } = await createTwice();

    const { account, hints } = await march.resultOfCheck(my.bank, OPENINGS.Débito - 1_000);

    expect(account.differenceCents).toBe(1_000);
    expect(hints).toMatchObject([
      {
        kind: "duplicate",
        movements: [{ id: first }, { id: again }],
        action: { type: "delete", movementId: again },
      },
      { kind: "in_transit" },
      { kind: "in_transit" },
    ]);
  });

  test("al quitar el segundo, cuadra", async () => {
    const { again } = await createTwice();
    await my.remove(again);

    const { account } = await march.resultOfCheck(my.bank, OPENINGS.Débito - 1_000);

    expect(account.differenceCents).toBe(0);
  });

  test("a 4 días no lo es", async () => {
    await my.create(my.expense({ date: "2026-03-10", cents: 1_000 }));
    await my.create(my.expense({ date: "2026-03-14", cents: 1_000 }));

    const { hints } = await march.resultOfCheck(my.bank, OPENINGS.Débito - 1_000);

    expect(hints).toMatchObject([{ kind: "in_transit" }, { kind: "in_transit" }]);
  });

  test("no lo es si quitarlo no cuadra", async () => {
    await my.create(my.expense({ date: "2026-03-10", cents: 1_000 }));
    await my.create(my.expense({ date: "2026-03-14", cents: 1_000 }));
    await my.create(my.expense({ date: "2026-03-14", cents: 1_000 }));

    const { hints } = await march.resultOfCheck(my.bank, OPENINGS.Débito - 2_500);

    expect(hints).toEqual([]);
  });
});

describe("otra cuenta", () => {
  test("sugiere pasar a esta el gasto que la cuadra", async () => {
    const { body } = await my.create(my.expense({ accountId: my.cash, cents: 640 }));
    await my.create(my.income({ accountId: my.cash, cents: 640 }));

    const { hints } = await march.resultOfCheck(my.bank, OPENINGS.Débito - 640);

    expect(hints).toMatchObject([
      {
        kind: "other_account",
        movements: [{ id: body.id }],
        action: { type: "move", movementId: body.id, field: "accountId", accountId: my.bank },
      },
    ]);
  });

  test("al pasarlo, cuadra", async () => {
    const { body } = await my.create(my.expense({ accountId: my.cash, cents: 640 }));
    await my.create(my.income({ accountId: my.cash, cents: 640 }));
    await my.edit(body.id, my.expense({ accountId: my.bank, cents: 640 }));

    const { account } = await march.resultOfCheck(my.bank, OPENINGS.Débito - 640);

    expect(account.differenceCents).toBe(0);
  });

  test("un pago que llegó a otra cuenta cambia su destino", async () => {
    const { body } = await my.create(my.transfer({ cents: 900, toAccountId: my.cash }));

    const { hints } = await march.resultOfCheck(my.card, LIMIT + OPENINGS.Tarjeta + 900);

    expect(hints).toMatchObject([
      {
        action: { type: "move", movementId: body.id, field: "toAccountId", accountId: my.card },
      },
    ]);
  });
});

describe("en tránsito", () => {
  test("sugiere marcar el que explica la diferencia", async () => {
    const { body } = await my.create(my.expense({ cents: 640 }));

    const { hints } = await march.resultOfCheck(my.bank, OPENINGS.Débito);

    expect(hints).toMatchObject([
      { kind: "in_transit", action: { type: "mark_pending", movementId: body.id } },
    ]);
  });

  test("marcado, ya no hay pistas", async () => {
    const { body } = await my.create(my.expense({ cents: 640 }));

    const { hints } = await march.resultOfCheck(my.bank, OPENINGS.Débito, {
      pendingIds: [body.id],
    });

    expect(hints).toEqual([]);
  });
});

describe("un pendiente que ya apareció", () => {
  /** Un gasto apartado y, en otra cuenta, uno igual que también explicaría la diferencia. */
  const setAside = async () => {
    const { body } = await my.create(my.expense({ accountId: my.bank, cents: 640 }));
    await my.create(my.expense({ accountId: my.cash, cents: 640 }));
    return body.id;
  };

  test("si volver a contarlo explica la diferencia, es lo primero que se pregunta", async () => {
    const pending = await setAside();

    const { hints } = await march.resultOfCheck(my.bank, OPENINGS.Débito - 640, {
      pendingIds: [pending],
    });

    expect(hints).toMatchObject([
      {
        kind: "appeared",
        movements: [{ id: pending }],
        action: { type: "unmark_pending", movementId: pending },
      },
      { kind: "other_account" },
    ]);
  });

  test("al volver a contarlo, cuadra", async () => {
    await setAside();

    const { account } = await march.resultOfCheck(my.bank, OPENINGS.Débito - 640);

    expect(account.differenceCents).toBe(0);
  });

  test.each([
    ["por otra cantidad", -639],
    ["en el otro sentido", 640],
  ])("si la diferencia es %s, no lo pregunta", async (_, differenceCents) => {
    const pending = await setAside();

    const { hints } = await march.resultOfCheck(my.bank, OPENINGS.Débito + differenceCents, {
      pendingIds: [pending],
    });

    expect(hints).not.toContainEqual(expect.objectContaining({ kind: "appeared" }));
  });
});

test("en una cuenta que nunca ha cuadrado no busca antes del mes", async () => {
  await my.create(my.expense({ date: "2026-02-10", cents: 640 }));

  const { account, hints } = await march.resultOfCheck(my.bank, OPENINGS.Débito);

  expect(account.differenceCents).toBe(640);
  expect(hints).toEqual([]);
});

test("si ya cuadró, busca lo que se registró después, aunque sea de antes del mes", async () => {
  await my.create(my.expense({ date: "2026-02-10", cents: 640 }));
  await march.resultOfCheck(my.bank, OPENINGS.Débito - 640);
  vi.advanceTimersByTime(1_000);
  const late = await my.create(my.expense({ date: "2026-02-20", cents: 640 }));

  const { account, hints } = await march.resultOfCheck(my.bank, OPENINGS.Débito - 640);

  expect(account).toMatchObject({ differenceCents: 640, reconciledDate: TODAY });
  expect(hints).toMatchObject([{ kind: "in_transit", movements: [{ id: late.body.id }] }]);
});

describe("un gasto que el asistente pasó a otra cuenta, cuadrada antes de deshacerlo", () => {
  /** El gasto es de antes de lo último que cuadró, así que solo lo delata que cambió después. */
  const undoAfterReconciling = async () => {
    const mcp = await recorderOf(my);
    const { body } = await my.create(my.expense({ date: "2026-03-10", cents: 640 }));
    const { body: corrected } = await mcp.correct(body.id, { account_id: my.cash });
    vi.advanceTimersByTime(1_000);
    await march.reconcileAll();
    vi.advanceTimersByTime(1_000);
    const { isError } = await mcp.undo(corrected.change_id);
    if (isError) throw new Error("No se deshizo la corrección de prueba");
    return body.id;
  };

  test("sale como pista en la cuenta a la que regresó", async () => {
    const id = await undoAfterReconciling();

    const { hints } = await march.resultOfCheck(my.bank, OPENINGS.Débito);

    expect(hints).toMatchObject([{ kind: "in_transit", movements: [{ id }] }]);
  });

  test("sale como pista en la cuenta de la que salió", async () => {
    const id = await undoAfterReconciling();

    const { hints } = await march.resultOfCheck(my.cash, OPENINGS.Efectivo - 640);

    expect(hints).toMatchObject([{ kind: "other_account", movements: [{ id }] }]);
  });
});
