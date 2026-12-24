import type { D1Database } from "@cloudflare/workers-types";
import {
  type Account,
  type Category,
  type CreditLimit,
  formatCents,
  monthLabel,
  type Movement,
  normalizeText,
  type Template,
  type NewAccount,
} from "contract";
import { type AuditScope, auditedBatch } from "../../src/core/audit/audit.ts";
import { ACCOUNT_AUDIT } from "../../src/features/accounts/account-audit.ts";
import { cardDateId, CREDIT_LIMIT_AUDIT } from "../../src/features/cards/card-audit.ts";
import { CATEGORY_AUDIT } from "../../src/features/categories/category-audit.ts";
import { findLastClosedMonth, monthIsOpen } from "../../src/features/closings/closed-months.ts";
import { MOVEMENT_AUDIT } from "../../src/features/movements/movement-audit.ts";
import { ownSearchText, searchSql } from "../../src/features/movements/movement-search.ts";
import { TEMPLATE_AUDIT } from "../../src/features/templates/template-audit.ts";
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
  accounts: (Omit<
    Account,
    "balanceCents" | "statementDay" | "lastReconciledDate" | "paymentDueDate"
  > &
    Pick<NewAccount, "statementDay">)[];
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
 * antes de escribir si pisaría algo hecho en la app o si hay un mes cerrado. Devuelve lo que conservó de la
 * app aunque `data` diga otra cosa.
 */
export async function importData(
  db: D1Database,
  userId: string,
  data: ImportData,
): Promise<string[]> {
  const conflicts = await findConflicts(db, userId, data);
  if (conflicts.length > 0) {
    throw new Error(`No se escribió nada:\n${conflicts.map((c) => `- ${c}`).join("\n")}`);
  }

  const statementDates = await findStatementDates(db, userId);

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
  const restoreStatementDates = db
    .prepare(
      `UPDATE movements AS m SET statement_date = ${field("statementDate")}
       FROM json_each(?2) AS j
       WHERE m.user_id = ?1 AND m.id = ${field("id")} AND m.date = ${field("date")}
         AND m.account_id = ${field("accountId")}`,
    )
    .bind(userId, statementDates);

  const statements = [
    // Lo que se leyó antes del `batch` sigue igual y ningún mes está cerrado (todos son posteriores a la fecha
    // vacía). Si no, `json` falla a propósito y se deshace todo.
    db
      .prepare(
        `SELECT CASE WHEN ${monthIsOpen("''")} AND ${STATEMENT_DATES} = ?2 THEN 1
           ELSE json('cambió: ' || ?2) END`,
      )
      .bind(userId, statementDates),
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
    restoreStatementDates,
    ...templates,
  ];
  const idsOf = (rows: { id: string }[]) => rows.map(({ id }) => id);
  const scopes: AuditScope[] = [
    { target: ACCOUNT_AUDIT, ids: idsOf(data.accounts) },
    { target: CATEGORY_AUDIT, ids: idsOf(data.categories) },
    { target: TEMPLATE_AUDIT, ids: idsOf(data.templates) },
    {
      target: CREDIT_LIMIT_AUDIT,
      ids: data.limits.map(({ accountId, fromDate }) => cardDateId(accountId, fromDate)),
    },
    // Todos, no solo los de `data`: también se borran los que ya no trae.
    { target: MOVEMENT_AUDIT, where: "source = 'import'" },
  ];
  try {
    await auditedBatch(db, { userId, actor: { type: "import" }, scopes }, statements);
  } catch (cause) {
    const changed =
      (await findConflicts(db, userId, data)).length > 0 ||
      (await findStatementDates(db, userId)) !== statementDates;
    if (!changed) throw cause;
    throw new Error(
      "No se escribió nada: algo cambió en la app mientras se importaba. Córrela otra vez.",
      { cause },
    );
  }
  return findKept(db, userId, data);
}

/** Las compras importadas que en la app se pasaron a otro corte, en JSON. `?1` es el usuario. */
const STATEMENT_DATES = `(SELECT json_group_array(json_object('id', x.id, 'date', x.date,
    'accountId', x.account_id, 'statementDate', x.statement_date))
  FROM (SELECT id, date, account_id, statement_date FROM movements
        WHERE user_id = ?1 AND source = 'import' AND statement_date IS NOT NULL ORDER BY id) AS x)`;

const findStatementDates = async (db: D1Database, userId: string): Promise<string> =>
  (await db.prepare(`SELECT ${STATEMENT_DATES} AS dates`).bind(userId).first<string>("dates")) ??
  "[]";

/** Los días de corte y límites que en la app son distintos de los de `data`: gana la app. */
async function findKept(db: D1Database, userId: string, data: ImportData): Promise<string[]> {
  const [days, limits] = await db.batch<{ name: string; own: number; file: number; date: string }>([
    db
      .prepare(
        `SELECT a.name, a.statement_day AS own, ${field("statementDay")} AS file
         FROM json_each(?2) AS j JOIN accounts a ON a.user_id = ?1 AND a.id = ${field("id")}
         WHERE a.statement_day <> ${field("statementDay")} ORDER BY a.sort_order, a.id`,
      )
      .bind(userId, JSON.stringify(data.accounts)),
    db
      .prepare(
        `SELECT a.name, l.from_date AS date, l.cents AS own, ${field("cents")} AS file
         FROM json_each(?2) AS j
         JOIN credit_limits l ON l.user_id = ?1 AND l.account_id = ${field("accountId")}
           AND l.from_date = ${field("fromDate")}
         JOIN accounts a ON a.user_id = ?1 AND a.id = l.account_id
         WHERE l.cents <> ${field("cents")} ORDER BY a.sort_order, a.id, l.from_date`,
      )
      .bind(userId, JSON.stringify(data.limits)),
  ]);
  return [
    ...(days?.results ?? []).map(
      ({ name, own, file }) =>
        `Día de corte de «${name}»: la app tiene ${own} y el archivo dice ${file}.`,
    ),
    ...(limits?.results ?? []).map(
      ({ name, date, own, file }) =>
        `Límite de «${name}» desde el ${date}: la app tiene $${formatCents(own)} y el archivo dice $${formatCents(file)}.`,
    ),
  ];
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
