import type { PurchaseMove, StatementCapture } from "contract";
import { buildStatementCapture, type ExpenseBody } from "contract/test";
import type { Ledger } from "../../movements/test/ledger.ts";
import { createCards } from "./cards.ts";

/** El día en que se consulta la tarjeta. */
export const TODAY = "2026-04-02";
/** El corte ya pasado, que es el que se compara con el banco, y el siguiente. */
export const CUT = "2026-03-15";
export const NEXT_CUT = "2026-04-15";
/** Hasta cuándo se paga el de marzo. */
export const DUE_DATE = "2026-03-31";

/**
 * La tarjeta del libro con corte el día 15, vista el 2 de abril, y los atajos para usarla. El reloj lo pone cada
 * archivo de prueba.
 */
export async function createMarchCard(my: Ledger) {
  const cards = createCards(my.client);
  const { status } = await my.accounts.edit(my.card, { statementDay: 15 });
  if (status !== 200) throw new Error(`No se guardó el día de corte de prueba: ${status}`);

  /** El id de lo que se acaba de registrar. */
  const idOf = (created: Awaited<ReturnType<Ledger["create"]>>) => {
    if (created.status !== 201) throw new Error(`No se registró en la tarjeta: ${created.status}`);
    return created.body.id;
  };
  const get = (today = TODAY) => cards.get(my.card, today);
  const capture = (bankCents: number, change: Partial<StatementCapture> = {}, date = CUT) =>
    cards.capture(
      my.card,
      date,
      buildStatementCapture({ today: TODAY, bankCents, dueDate: DUE_DATE, ...change }),
    );

  return {
    get,
    /** El último corte ya pasado. */
    async statement() {
      const { currentStatement } = await get();
      if (!currentStatement) throw new Error("La tarjeta de prueba no tiene un corte pasado");
      return currentStatement;
    },
    /** Compra con la tarjeta y devuelve el id de la compra. */
    buy: async (date: string, cents: number, change: Partial<ExpenseBody> = {}) =>
      idOf(await my.create(my.expense({ date, cents, accountId: my.card, ...change }))),
    /** Le paga desde Débito. */
    pay: async (date: string, cents: number) =>
      idOf(await my.create(my.transfer({ date, cents, toAccountId: my.card }))),
    setLimit: (fromDate: string, cents: number) => cards.setLimit(my.card, fromDate, cents),
    removeLimit: (fromDate: string) => cards.removeLimit(my.card, fromDate),
    /** Guarda lo que pide el banco. */
    capture,
    /** Deja un corte ya comparado, cuando lo que se prueba es lo que sigue. */
    async prepareCaptured(...args: Parameters<typeof capture>) {
      const { status } = await capture(...args);
      if (status !== 200) throw new Error(`No se comparó el corte de prueba: ${status}`);
    },
    movePurchases: (movementIds: string[], to: PurchaseMove["to"] = "next", date = CUT) =>
      cards.movePurchases(my.card, date, { movementIds, to }),
    async movement(id: string) {
      const found = (await my.page()).movements.find((m) => m.id === id);
      if (!found) throw new Error("No existe el movimiento de prueba");
      return found;
    },
    /** Las fechas para pagar que pide la lista de cuentas. */
    dueDates: async () =>
      (await my.accounts.list()).flatMap(({ paymentDueDate }) => paymentDueDate ?? []),
  };
}

export type MarchCard = Awaited<ReturnType<typeof createMarchCard>>;
