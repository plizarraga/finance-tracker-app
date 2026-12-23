import type { D1Database } from "@cloudflare/workers-types";
import type { MovementType } from "contract";
import { importData } from "../../../../scripts/import/write.ts";

export type ImportedMovement = {
  id?: string;
  type: MovementType;
  date: string;
  cents: number;
  accountId: string;
  toAccountId?: string;
  categoryId?: string;
  name?: string;
  note?: string;
  importRef?: string;
};

/** Importa movimientos sueltos con lo mínimo que pide cada prueba. Reemplaza lo importado antes. */
export async function importMovements(
  db: D1Database,
  userId: string,
  movements: ImportedMovement[],
): Promise<void> {
  await importData(db, userId, {
    accounts: [],
    limits: [],
    categories: [],
    templates: [],
    movements: movements.map((m) => {
      const { id = crypto.randomUUID() } = m;
      return {
        name: "",
        note: "",
        importRef: id,
        ...m,
        id,
        toAccountId: m.toAccountId ?? null,
        categoryId: m.categoryId ?? null,
        createdAt: 0,
      };
    }),
  });
}
