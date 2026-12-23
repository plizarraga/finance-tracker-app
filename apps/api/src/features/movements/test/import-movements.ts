import type { D1Database } from "@cloudflare/workers-types";
import { importData } from "../../../../scripts/import/write.ts";
import { buildImportedMovement, type ImportedMovement } from "./imported-movement.factory.ts";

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
    movements: movements.map(buildImportedMovement),
  });
}
