import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import { MOVEMENT_TYPE_LABELS, normalizeText } from "contract";

/*
 * `movements.search` tiene dos partes separadas por un salto de línea: el nombre y la nota, y las etiquetas
 * (tipo, categoría y cuentas). Cada palabra lleva un espacio delante, también la primera de cada parte: así
 * buscar « ia» encuentra la que empieza así y no «farmacia». El texto normalizado nunca trae saltos de línea, así que un renombre puede
 * cambiar las etiquetas en SQL sin tocar lo demás.
 */

/** La parte propia del movimiento; se normaliza aquí porque SQLite no sabe quitar acentos. */
export const ownSearchText = (movement: { name: string; note: string }): string =>
  ` ${normalizeText(`${movement.name} ${movement.note}`)}`;

/** El trozo de `search` que tiene una palabra que empieza con `word`, ya normalizada. */
export const wordStart = (word: string): string => ` ${word}`;

const TYPE_LABEL_CASES = Object.entries(MOVEMENT_TYPE_LABELS)
  .map(([type, label]) => `WHEN '${type}' THEN ' ${normalizeText(label)}'`)
  .join(" ");

/** Etiquetas de `row`, el alias de algo con las columnas de `movements`. `?1` es el usuario. */
const labelsSql = (row: string) => {
  const nameOf = (table: "accounts" | "categories", column: string) =>
    `COALESCE(' ' || (SELECT x.name_search FROM ${table} x
                      WHERE x.user_id = ?1 AND x.id = ${row}.${column}), '')`;
  return `CASE ${row}.type ${TYPE_LABEL_CASES} END
    || ${nameOf("categories", "category_id")}
    || ${nameOf("accounts", "account_id")}
    || ${nameOf("accounts", "to_account_id")}`;
};

/** `search` completo de una fila nueva; `ownText` es la expresión con el resultado de `ownSearchText`. */
export const searchSql = (row: string, ownText: string) =>
  `${ownText} || char(10) || ${labelsSql(row)}`;

/**
 * Vuelve a armar las etiquetas de los movimientos de una cuenta o categoría. Va en el mismo `batch` que
 * el renombre, después de él, y solo escribe las filas que de verdad cambian.
 */
export function relabelMovements(
  db: D1Database,
  userId: string,
  column: "account_id" | "to_account_id" | "category_id",
  id: string,
): D1PreparedStatement {
  const search = searchSql("m", "substr(m.search, 1, instr(m.search, char(10)) - 1)");
  return db
    .prepare(
      `UPDATE movements AS m SET search = ${search}
       WHERE m.user_id = ?1 AND m.${column} = ?2 AND m.search <> ${search}`,
    )
    .bind(userId, id);
}
