import { accountCheckResultSchema, closingSchema } from "contract";
import { createCards } from "../../cards/test/cards.ts";
import type { Ledger } from "../../movements/test/ledger.ts";
import { type CheckBody, createClosings } from "./closings.ts";

export const MONTH = "2026-03";
export const LAST_DAY = "2026-03-31";
/** El día en que se hace el cierre. */
export const TODAY = "2026-04-02";

/**
 * El cierre de marzo sobre el libro, hecho el 2 de abril. La tarjeta recibe su límite, porque sin él no se puede
 * comprobar. El reloj lo pone cada archivo de prueba.
 */
export async function createMarchClosing(my: Ledger, limitCents: number) {
  const closings = createClosings(my.client);
  const cards = createCards(my.client);
  const { status } = await cards.setLimit(my.card, "2026-01-01", limitCents);
  if (status !== 200) throw new Error(`No se guardó el límite de prueba: ${status}`);

  const check = (accountId: string, answeredCents: number, change: Partial<CheckBody> = {}) =>
    closings.check(MONTH, accountId, { today: TODAY, answeredCents, ...change });
  const close = (month = MONTH, today = TODAY) => closings.close(month, today);

  /** Cuadra las tres cuentas del libro con su saldo actual. */
  const reconcileAll = async (month = MONTH, today = TODAY) => {
    const { Débito = 0, Efectivo = 0, Tarjeta = 0 } = await my.balances();
    await closings.check(month, my.bank, { today, answeredCents: Débito });
    await closings.check(month, my.cash, { today, answeredCents: Efectivo });
    await closings.check(month, my.card, { today, answeredCents: limitCents + Tarjeta });
  };

  return {
    cards,
    check,
    /** La comprobación, sin errores. */
    checked: async (...args: Parameters<typeof check>) =>
      accountCheckResultSchema.parse((await check(...args)).body),
    get: () => closings.get(MONTH),
    list: closings.list,
    close,
    reopen: (month = MONTH) => closings.reopen(month),
    reconcileAll,
    /** Cuadra todo y cierra. Devuelve el mes cerrado. */
    closeAll: async (month = MONTH, today = TODAY) => {
      await reconcileAll(month, today);
      const res = await close(month, today);
      if (res.status !== 200) throw new Error(`No se cerró el mes de prueba: ${res.status}`);
      return closingSchema.parse(res.body);
    },
  };
}

export type MarchClosing = Awaited<ReturnType<typeof createMarchClosing>>;
