import type { D1Database } from "@cloudflare/workers-types";
import {
  type Account,
  type Category,
  type CreditLimit,
  monthLabel,
  type Movement,
  normalizeText,
  type Template,
} from "contract";
import { findLastClosedMonth } from "../../src/features/closings/closed-months.ts";
import { ownSearchText, searchSql } from "../../src/features/movements/movement-search.ts";
import { isStableId } from "./ids.ts";

export type ImportMovement = Pick<
  Movement,
  | "id"
  | "type"
  | "date"
  | "cents"
  | "accountId"
  | "toAccountId"
  | "categoryId"
  | "name"
  | "note"
  | "createdAt"
> & { importRef: string };

/** Lo que debe quedar en la base, ya validado. */
export type ImportData = {
  accounts: Omit<Account, "balanceCents">[];
  limits: (CreditLimit & { accountId: string })[];
  categories: Category[];
  templates: Template[];
  movements: ImportMovement[];
};

/** Un parámetro de D1 admite 2 MB, y un movimiento con su nota al máximo ocupa unos 5 KB. */
const ROWS_PER_STATEMENT = 250;

const field = (key: string) => `json_extract(j.value, '$.${key}')`;
const fields = (...keys: string[]) => keys.map(field).join(", ");

export async function findOnlyUser(db: D1Database): Promise<string> {
  const { results } = await db.prepare("SELECT id FROM user LIMIT 10").all<{ id: string }>();
  const [user] = results;
  if (!user || results.length > 1) {
    throw new Error(`Debe haber un solo usuario y hay ${results.length}. No se escribió nada.`);
  }
  return user.id;
}

/**
 * Deja lo importado exactamente como `data`, en un solo `batch`: repetirla no cambia nada y lo registrado
 * en la app no se toca, tampoco los límites, el día de corte ni el corte en que entró una compra. Se detiene
 * antes de escribir si pisaría algo hecho en la app o si hay un mes cerrado.
 */
export async function importData(db: D1Database, userId: string, data: ImportData): Promise<void> {
  const conflicts = await findConflicts(db, userId, data);
  if (conflicts.length > 0) {
    throw new Error(`No se escribió nada:\n${conflicts.map((c) => `- ${c}`).join("\n")}`);
  }

  const moved = await db
    .prepare(
      `SELECT id, date, account_id AS accountId, statement_date AS statementDate FROM movements
       WHERE user_id = ?1 AND source = 'import' AND statement_date IS NOT NULL`,
    )
    .bind(userId)
    .all<object>();

  const now = Date.now();
  const insert = (sql: string, rows: object[]) =>
    db.prepare(sql).bind(userId, JSON.stringify(rows), now);
  const searchable = <Row extends { name: string }>(row: Row) => ({
    ...row,
    nameSearch: normalizeText(row.name),
  });
  // Las fechas de una cuenta o categoría no cambian al repetir: si cambiaran, parecería editada en la app.
  const archivedAt = (table: string) =>
    `CASE WHEN excluded.archived_at IS NOT NULL THEN COALESCE(${table}.archived_at, excluded.archived_at) END`;

  const chunks = Array.from(
    { length: Math.ceil(data.movements.length / ROWS_PER_STATEMENT) },
    (_, i) => data.movements.slice(i * ROWS_PER_STATEMENT, (i + 1) * ROWS_PER_STATEMENT),
  );

  const templates =
    data.templates.length === 0
      ? []
      : [
          insert(
            `INSERT INTO templates (user_id, id, type, name, cents, account_id, to_account_id, category_id,
         note, pinned, last_used_at, repeat_months, anchor_day, next_date, created_at, updated_at)
       SELECT ?1, ${fields("id", "type", "name", "cents", "accountId", "toAccountId", "categoryId")},
         ${fields("note", "pinned", "lastUsedAt", "repeatMonths", "anchorDay", "nextDate")}, ?3, ?3
       FROM json_each(?2) AS j WHERE true
       ON CONFLICT (user_id, id) DO NOTHING`,
            data.templates,
          ),
        ];

  const limits =
    data.limits.length === 0
      ? []
      : [
          insert(
            `INSERT INTO credit_limits (user_id, account_id, from_date, cents, created_at, updated_at)
       SELECT ?1, ${fields("accountId", "fromDate", "cents")}, ?3, ?3
       FROM json_each(?2) AS j WHERE true
       ON CONFLICT DO NOTHING`,
            data.limits,
          ),
        ];

  // Lo importado se borra y se vuelve a meter: cada compra regresa al corte que se le puso en la app, salvo
  // que ahora traiga otra fecha u otra cuenta.
  const statementDates =
    moved.results.length === 0
      ? []
      : [
          db
            .prepare(
              `UPDATE movements AS m SET statement_date = ${field("statementDate")}
               FROM json_each(?2) AS j
               WHERE m.user_id = ?1 AND m.id = ${field("id")} AND m.date = ${field("date")}
                 AND m.account_id = ${field("accountId")}`,
            )
            .bind(userId, JSON.stringify(moved.results)),
        ];

  await db.batch([
    insert(
      `INSERT INTO accounts (user_id, id, name, name_search, kind, opening_cents, opening_date,
         earns_yield, sort_order, statement_day, archived_at, created_at, updated_at)
       SELECT ?1, ${fields("id", "name", "nameSearch", "kind", "openingCents", "openingDate")},
         ${fields("earnsYield", "sortOrder", "statementDay")}, CASE ${field("archived")} WHEN 1 THEN ?3 END, ?3, ?3
       FROM json_each(?2) AS j WHERE true
       ON CONFLICT (user_id, id) DO UPDATE SET kind = excluded.kind,
         opening_cents = excluded.opening_cents, opening_date = excluded.opening_date,
         earns_yield = excluded.earns_yield, sort_order = excluded.sort_order,
         statement_day = CASE WHEN excluded.kind = 'credit'
           THEN COALESCE(accounts.statement_day, excluded.statement_day) END,
         archived_at = ${archivedAt("accounts")}`,
      data.accounts.map(searchable),
    ),
    ...limits,
    insert(
      `INSERT INTO categories (user_id, id, name, name_search, kind, essential, archived_at,
         created_at, updated_at)
       SELECT ?1, ${fields("id", "name", "nameSearch", "kind", "essential")},
         CASE ${field("archived")} WHEN 1 THEN ?3 END, ?3, ?3
       FROM json_each(?2) AS j WHERE true
       ON CONFLICT (user_id, id) DO UPDATE SET essential = excluded.essential,
         archived_at = ${archivedAt("categories")}`,
      data.categories.map(searchable),
    ),
    // Con ids que salen del contenido, borrar todo y volver a meterlo equivale a cambiar solo lo distinto.
    // Lo que se edite en la app justo ahora no se borra: choca al insertarlo y se deshace todo.
    db
      .prepare(
        `DELETE FROM movements
         WHERE user_id = ?1 AND source = 'import' AND updated_at = created_at`,
      )
      .bind(userId),
    ...chunks.map((movements) =>
      db
        .prepare(
          `INSERT INTO movements (user_id, id, type, date, cents, account_id, to_account_id,
             category_id, name, note, search, source, import_ref, created_at, updated_at)
           SELECT ?1, n.id, n.type, n.date, n.cents, n.account_id, n.to_account_id, n.category_id,
             n.name, n.note, ${searchSql("n", "n.text")}, 'import', n.import_ref,
             n.created_at, n.created_at
           FROM (SELECT ${field("id")} AS id, ${field("type")} AS type, ${field("date")} AS date,
                   ${field("cents")} AS cents, ${field("accountId")} AS account_id,
                   ${field("toAccountId")} AS to_account_id, ${field("categoryId")} AS category_id,
                   ${field("name")} AS name, ${field("note")} AS note, ${field("text")} AS text,
                   ${field("importRef")} AS import_ref, ${field("createdAt")} AS created_at
                 FROM json_each(?2) AS j) AS n`,
        )
        .bind(userId, JSON.stringify(movements.map((m) => ({ ...m, text: ownSearchText(m) })))),
    ),
    ...statementDates,
    ...templates,
  ]);
}

/** Lo que se hizo en la app y la importación pisaría. */
async function findConflicts(db: D1Database, userId: string, data: ImportData): Promise<string[]> {
  type Edited = { name: string; date: string };
  type Named = { id: string; name: string; nameSearch: string; edited: number };
  const [movements, accounts, categories] = await db.batch<Edited | Named>([
    db
      .prepare(
        `SELECT name, date FROM movements
         WHERE user_id = ?1 AND source = 'import' AND updated_at <> created_at ORDER BY date, id`,
      )
      .bind(userId),
    db
      .prepare(
        `SELECT id, name, name_search AS nameSearch, updated_at <> created_at AS edited
         FROM accounts WHERE user_id = ?1`,
      )
      .bind(userId),
    db
      .prepare(
        `SELECT id, name, kind || ' ' || name_search AS nameSearch, updated_at <> created_at AS edited
         FROM categories WHERE user_id = ?1`,
      )
      .bind(userId),
  ]);

  const closed = await findLastClosedMonth(db, userId);
  const conflicts = closed
    ? [`${monthLabel(closed)} está cerrado. Reábrelo antes de importar.`]
    : [];
  conflicts.push(
    ...((movements?.results ?? []) as Edited[]).map(
      ({ name, date }) => `El movimiento importado «${name}» del ${date} se editó en la app.`,
    ),
  );
  const compare = (what: string, rows: Named[], ids: Set<string>, names: Set<string>) => {
    for (const { id, name, nameSearch, edited } of rows) {
      if (ids.has(id) && edited) {
        conflicts.push(`La ${what} importada «${name}» se editó en la app.`);
      } else if (!isStableId(id) && names.has(nameSearch)) {
        conflicts.push(`Ya hay una ${what} «${name}» creada en la app.`);
      }
    }
  };
  compare(
    "cuenta",
    (accounts?.results ?? []) as Named[],
    new Set(data.accounts.map(({ id }) => id)),
    new Set(data.accounts.map(({ name }) => normalizeText(name))),
  );
  compare(
    "categoría",
    (categories?.results ?? []) as Named[],
    new Set(data.categories.map(({ id }) => id)),
    new Set(data.categories.map(({ kind, name }) => `${kind} ${normalizeText(name)}`)),
  );
  return conflicts;
}
