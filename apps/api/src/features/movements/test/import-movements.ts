import type { D1Database } from "@cloudflare/workers-types";
import type { MovementType } from "contract";
import { ownSearchText, searchSql } from "../movement-search.ts";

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

/**
 * Mete movimientos como lo hará la importación: directo a la base, sin las reglas de la API. Las filas
 * van en un solo parámetro JSON porque D1 admite 100 por sentencia.
 */
export async function importMovements(
  db: D1Database,
  userId: string,
  movements: ImportedMovement[],
): Promise<void> {
  const rows = movements.map((m) => {
    const { name = "", note = "", id = crypto.randomUUID() } = m;
    return { ...m, id, name, note, text: ownSearchText({ name, note }) };
  });
  const field = (key: string) => `json_extract(j.value, '$.${key}')`;
  await db
    .prepare(
      `INSERT INTO movements (user_id, id, type, date, cents, account_id, to_account_id, category_id,
         name, note, search, source, import_ref, created_at, updated_at)
       SELECT ?1, n.id, n.type, n.date, n.cents, n.account_id, n.to_account_id, n.category_id,
         n.name, n.note, ${searchSql("n", "n.text")}, 'import', n.import_ref, 0, 0
       FROM (SELECT ${field("id")} AS id, ${field("type")} AS type, ${field("date")} AS date,
               ${field("cents")} AS cents, ${field("accountId")} AS account_id,
               ${field("toAccountId")} AS to_account_id, ${field("categoryId")} AS category_id,
               ${field("name")} AS name, ${field("note")} AS note, ${field("text")} AS text,
               ${field("importRef")} AS import_ref
             FROM json_each(?2) AS j) AS n`,
    )
    .bind(userId, JSON.stringify(rows))
    .run();
}
