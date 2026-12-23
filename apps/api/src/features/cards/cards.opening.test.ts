import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { signedInClient } from "../../test/client.ts";
import { failsWith } from "../../test/fails-with.ts";
import { createLedger, type Ledger, type Openings } from "../movements/test/ledger.ts";
import { createMarchCard, CUT, type MarchCard, NEXT_CUT, TODAY } from "./test/march-card.ts";

const OPENINGS: Openings = { Débito: 100_000, Efectivo: 20_000, Tarjeta: -30_000 };
/** Lo que se debe al abrirla. */
const OWED = -OPENINGS.Tarjeta;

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

const openOn = (openingDate: string) => my.accounts.edit(my.card, { openingDate });

describe("la apertura de la tarjeta", () => {
  test("si es posterior al último corte, se dice cuál será el primero", async () => {
    await openOn("2026-03-16");

    const seen = await card.get();

    expect(seen).toMatchObject({ currentStatement: null, nextStatement: { date: NEXT_CUT } });
  });

  test("un corte anterior a ella no se compara", async () => {
    await openOn("2026-03-16");

    const res = await card.capture(OWED);

    expect(res).toMatchObject(failsWith(422, "statement_not_found"));
  });

  test("el del mismo día sí: ya trae lo que se debía al abrir y las compras de ese día", async () => {
    await openOn(CUT);
    await card.buy(CUT, 1_000);

    const { askedCents } = await card.statement();
    const { status } = await card.capture(OWED + 1_000);

    expect(askedCents).toBe(OWED + 1_000);
    expect(status).toBe(200);
  });

  test("si todavía no llega, el primer corte es el siguiente a ella", async () => {
    await openOn("2026-04-20");

    const seen = await card.get();

    expect(seen).toMatchObject({ currentStatement: null, nextStatement: { date: "2026-05-15" } });
  });

  test("al moverla después de un corte ya comparado, Cuentas tampoco pide pagarlo", async () => {
    await card.prepareCaptured(OWED);

    const { status } = await openOn("2026-03-16");

    expect(status).toBe(200);
    expect(await card.dueDates()).toEqual([]);
  });
});
