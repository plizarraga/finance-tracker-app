import { normalizeText } from "contract";
import { previousStateSql, snapshotSql } from "../src/features/assistants/assistant-changes.ts";
import { ownSearchText, searchSql } from "../src/features/movements/movement-search.ts";
import {
  DEMO_ACCOUNTS,
  DEMO_ASSISTANT,
  DEMO_CATEGORIES,
  DEMO_LIMITS,
  demoChanges,
  demoMovements,
  demoTemplates,
  OPENING_DATE,
} from "./demo-data.ts";
import { quote } from "./quote.ts";

/** Marca los movimientos de prueba: son los únicos que pueden existir para sembrar otra vez. */
const SOURCE = "demo";

/** D1 admite 100 KB por sentencia, y cada movimiento ocupa unos 350 bytes. */
const ROWS_PER_STATEMENT = 150;

/** El usuario, solo si es el único y no hay movimientos ajenos: si no, ninguna sentencia escribe. */
const ONLY_USER = `(SELECT id FROM user
  WHERE (SELECT COUNT(*) FROM user) = 1
    AND NOT EXISTS (SELECT 1 FROM movements WHERE source <> '${SOURCE}')) AS u`;

/** El usuario con ese correo, aunque haya otros, solo si él no tiene movimientos ajenos. */
const userWith = (email: string) => `(SELECT id FROM user
  WHERE email = ${quote(email)}
    AND NOT EXISTS (SELECT 1 FROM movements
      WHERE user_id = user.id AND source <> '${SOURCE}')) AS u`;

/** Lo que impide sembrar: cuántos usuarios hay, movimientos ajenos y nombres ya ocupados por otros. */
export function blockersSql(): string {
  const taken = (table: string, rows: { id: string; name: string }[]) =>
    `(SELECT COUNT(*) FROM ${table}
      WHERE name IN (${rows.map(({ name }) => quote(name)).join(", ")})
        AND id NOT IN (${rows.map(({ id }) => quote(id)).join(", ")}))`;
  return `SELECT (SELECT COUNT(*) FROM user) AS users,
    (SELECT COUNT(*) FROM movements WHERE source <> '${SOURCE}') AS movements,
    ${taken("accounts", DEMO_ACCOUNTS)} + ${taken("categories", DEMO_CATEGORIES)} AS names`;
}

const field = (key: string) => `json_extract(j.value, '$.${key}')`;
const fields = (...keys: string[]) => keys.map(field).join(", ");

/**
 * Arma el SQL que siembra desde 2024 hasta `today`. Lo que ya está sembrado se queda como esté. `onlyFor` es el correo
 * del usuario que lo recibe cuando hay varios: es solo para `e2e/`. Sin él, debe haber uno solo.
 */
export function buildDemoSql(today: string, { onlyFor }: { onlyFor?: string } = {}): string {
  const owner = onlyFor === undefined ? ONLY_USER : userWith(onlyFor);
  const now = Date.now();
  const archivedAt = `CASE ${field("archived")} WHEN 1 THEN ${now} END`;
  const from = (rows: object[]) =>
    `FROM ${owner}, json_each(${quote(JSON.stringify(rows))}) AS j WHERE true
     ON CONFLICT DO NOTHING;`;
  const searchable = <Row extends { name: string }>(row: Row, sortOrder: number) => ({
    ...row,
    nameSearch: normalizeText(row.name),
    sortOrder,
  });

  const statements = [
    `INSERT INTO accounts (user_id, id, name, name_search, kind, opening_cents, opening_date,
       earns_yield, statement_day, sort_order, archived_at, created_at, updated_at)
     SELECT u.id, ${fields("id", "name", "nameSearch", "kind", "openingCents")}, '${OPENING_DATE}',
       ${fields("earnsYield", "statementDay", "sortOrder")}, ${archivedAt}, ${now}, ${now}
     ${from(DEMO_ACCOUNTS.map(searchable))}`,
    `INSERT INTO credit_limits (user_id, account_id, from_date, cents, created_at, updated_at)
     SELECT u.id, ${fields("accountId", "fromDate", "cents")}, ${now}, ${now}
     ${from(DEMO_LIMITS)}`,
    `INSERT INTO categories (user_id, id, name, name_search, kind, essential, archived_at,
       created_at, updated_at)
     SELECT u.id, ${fields("id", "name", "nameSearch", "kind", "essential")}, ${archivedAt},
       ${now}, ${now}
     ${from(DEMO_CATEGORIES.map(searchable))}`,
    `INSERT INTO templates (user_id, id, type, name, cents, account_id, to_account_id, category_id,
       note, pinned, last_used_at, repeat_months, next_date, anchor_day, created_at, updated_at)
     SELECT u.id, ${fields("id", "type", "name", "cents", "accountId", "toAccountId", "categoryId")},
       ${fields("note", "pinned", "lastUsedAt", "repeatMonths", "nextDate")},
       CAST(substr(${field("nextDate")}, 9) AS INTEGER), ${now}, ${now}
     ${from(demoTemplates(today))}`,
  ];

  const changes = demoChanges(today);
  const changeOf = new Map(changes.map((change) => [change.movementId, change]));
  const movements = demoMovements(today).map((m) => {
    const change = changeOf.get(m.id);
    return {
      ...m,
      text: ownSearchText(m),
      assistantId: change?.action === "create" ? DEMO_ASSISTANT.id : null,
      createdAt: change?.createdAt ?? now,
    };
  });
  // `searchSql` espera al usuario en `?1`, y un archivo no lleva parámetros.
  const search = searchSql("n", "n.text").replaceAll("?1", "n.user_id");
  for (let i = 0; i < movements.length; i += ROWS_PER_STATEMENT) {
    const rows = quote(JSON.stringify(movements.slice(i, i + ROWS_PER_STATEMENT)));
    statements.push(
      `INSERT INTO movements (user_id, id, type, date, cents, account_id, to_account_id,
         category_id, name, note, search, source, assistant_id, created_at, updated_at)
       SELECT n.user_id, n.id, n.type, n.date, n.cents, n.account_id, n.to_account_id,
         n.category_id, n.name, n.note, ${search}, '${SOURCE}', n.assistant_id,
         n.created_at, n.created_at
       FROM (SELECT u.id AS user_id, ${field("id")} AS id, ${field("type")} AS type,
               ${field("date")} AS date, ${field("cents")} AS cents,
               ${field("accountId")} AS account_id, ${field("toAccountId")} AS to_account_id,
               ${field("categoryId")} AS category_id, ${field("name")} AS name,
               ${field("note")} AS note, ${field("text")} AS text,
               ${field("assistantId")} AS assistant_id, ${field("createdAt")} AS created_at
             FROM ${owner}, json_each(${rows}) AS j) AS n
       WHERE true
       ON CONFLICT DO NOTHING;`,
    );
  }
  statements.push(
    // La huella de un token son 64 dígitos hexadecimales: con esta no entra nadie. Es única en toda la base: lleva el
    // id del usuario para que cada uno tenga su asistente.
    `INSERT INTO assistants (user_id, id, name, token_hash, can_record, time_zone, last_used_at,
       created_at, updated_at)
     SELECT u.id, ${quote(DEMO_ASSISTANT.id)}, ${quote(DEMO_ASSISTANT.name)}, 'sin token ' || u.id, 1,
       ${quote(DEMO_ASSISTANT.timeZone)}, ${now}, ${now}, ${now}
     FROM ${owner} WHERE true
     ON CONFLICT DO NOTHING;`,
    // Un alta solo se deshace si el movimiento lleva a su asistente: los sembrados antes de que hubiera no lo llevan.
    `INSERT INTO assistant_changes (user_id, id, assistant_id, request_key, request, action,
       movement_id, before_state, after_state, created_at)
     SELECT u.id, ${field("id")}, a.id, ${field("id")}, '{}', ${field("action")}, m.id,
       CASE ${field("action")} WHEN 'edit'
         THEN json_set(${previousStateSql("m")}, '$.cents', ${field("from")}) END,
       ${snapshotSql("m")}, max(${field("createdAt")}, m.created_at)
     FROM ${owner}, json_each(${quote(JSON.stringify(changes))}) AS j
     JOIN assistants a ON a.user_id = u.id AND a.id = ${quote(DEMO_ASSISTANT.id)}
     JOIN movements m ON m.user_id = u.id AND m.id = ${field("movementId")}
     WHERE ${field("action")} = 'edit' OR m.assistant_id = a.id
     ON CONFLICT DO NOTHING;`,
  );
  return `${statements.join("\n")}\n`;
}
