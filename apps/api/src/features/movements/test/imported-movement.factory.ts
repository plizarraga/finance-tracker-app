import { uniqueId } from "contract/test";
import type { ImportMovement } from "../../../../scripts/import/write.ts";

/** Lo que distingue a un movimiento importado; lo demás tiene un valor por defecto. */
export type ImportedMovement = Pick<ImportMovement, "type" | "date" | "cents" | "accountId"> &
  Partial<ImportMovement>;

/** Un movimiento como lo escribe la importación. Sin `importRef`, el suyo es su id. */
export function buildImportedMovement(change: ImportedMovement): ImportMovement {
  const { id = uniqueId() } = change;
  return {
    name: "",
    note: "",
    importRef: id,
    toAccountId: null,
    categoryId: null,
    createdAt: 0,
    ...change,
    id,
  };
}
