import { uniqueId } from "contract/test";
import type { Ledger } from "../../movements/test/ledger.ts";
import { assistantOf } from "./assistant-of.ts";

/** Lo que responde registrar o corregir. */
export type Recorded = {
  change_id: string;
  already_recorded: boolean;
  movement: { id: string; date: string; name: string; amount: string };
  balances: { account: string; balance: string }[];
  error?: string;
};

/** Un asistente con permiso de registrar, y los datos que más repite sobre las cuentas del libro. */
export async function recorderOf(my: Ledger, options: Parameters<typeof assistantOf>[1] = {}) {
  const assistant = await assistantOf(my, options);
  const expense = (change: Record<string, unknown> = {}) => ({
    idempotency_key: uniqueId(),
    amount: "123.45",
    account_id: my.bank,
    category_id: my.food,
    name: "Tacos",
    ...change,
  });
  const record = (change: Record<string, unknown> = {}) =>
    assistant.use<Recorded>("record_expense", expense(change));
  return {
    ...assistant,
    expense,
    record,
    correct: (movementId: string, change: Record<string, unknown>) =>
      assistant.use<Recorded>("correct_movement", {
        idempotency_key: uniqueId(),
        movement_id: movementId,
        ...change,
      }),
    undo: (changeId: string) => assistant.use("undo_change", { change_id: changeId }),
    /** Registra un gasto y lanza si no se guardó: la prueba parte de él. */
    recorded: async (change: Record<string, unknown> = {}) => {
      const { isError, body } = await record(change);
      if (isError) throw new Error(`No se registró el gasto de prueba: ${body.error}`);
      return body;
    },
  };
}

export type Recorder = Awaited<ReturnType<typeof recorderOf>>;
