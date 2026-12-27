import type { D1Database } from "@cloudflare/workers-types";
import {
  addDays,
  type CardPurchase,
  type CreditLimit,
  NEAR_STATEMENT_DAYS,
  type PurchaseMove,
  type StatementCapture,
} from "contract";
import { auditedBatch, PERSON } from "../../core/audit/audit.ts";
import { MOVEMENT_AUDIT } from "../movements/movement-audit.ts";
import { NEWEST_FIRST } from "../movements/movement-order.ts";
import { cardDateId, CREDIT_LIMIT_AUDIT, STATEMENT_AUDIT } from "./card-audit.ts";
import { EFFECTIVE_STATEMENT, NATURAL_STATEMENT, statementDateSql } from "./statement-date.ts";

/** El límite de la tarjeta `a` que valía el día `date`. `?1` es el usuario. */
export const creditLimitSql = (date: string) =>
  `(SELECT l.cents FROM credit_limits l
    WHERE l.user_id = ?1 AND l.account_id = a.id AND l.from_date <= ${date}
    ORDER BY l.from_date DESC LIMIT 1)`;

export async function findCurrentLimit(
  db: D1Database,
  userId: string,
  accountId: string,
  today: string,
): Promise<number | null> {
  return db
    .prepare(
      `SELECT ${creditLimitSql("?3")} AS cents FROM accounts a WHERE a.user_id = ?1 AND a.id = ?2`,
    )
    .bind(userId, accountId, today)
    .first<number>("cents");
}

/** Del más reciente al más viejo. */
export async function findCreditLimits(
  db: D1Database,
  userId: string,
  accountId: string,
): Promise<CreditLimit[]> {
  const { results } = await db
    .prepare(
      `SELECT from_date AS fromDate, cents FROM credit_limits
       WHERE user_id = ?1 AND account_id = ?2 ORDER BY from_date DESC`,
    )
    .bind(userId, accountId)
    .all<CreditLimit>();
  return results;
}

/** Un límite por día: repetir la fecha lo corrige. Devuelve si se guardó. */
export async function saveCreditLimit(
  db: D1Database,
  userId: string,
  accountId: string,
  { fromDate, cents }: CreditLimit,
): Promise<boolean> {
  const save = db
    .prepare(
      `INSERT INTO credit_limits (user_id, account_id, from_date, cents, created_at, updated_at)
       SELECT ?1, a.id, ?3, ?4, ?5, ?5 FROM accounts a
       WHERE a.user_id = ?1 AND a.id = ?2 AND a.kind = 'credit'
       ON CONFLICT (user_id, account_id, from_date)
         DO UPDATE SET cents = excluded.cents, updated_at = excluded.updated_at
       RETURNING from_date`,
    )
    .bind(userId, accountId, fromDate, cents, Date.now());
  const ids = [cardDateId(accountId, fromDate)];
  const [saved] = await auditedBatch(
    db,
    { userId, actor: PERSON, scopes: [{ target: CREDIT_LIMIT_AUDIT, ids }] },
    [save],
  );
  return Boolean(saved?.results.length);
}

export async function deleteCreditLimit(
  db: D1Database,
  userId: string,
  accountId: string,
  fromDate: string,
): Promise<void> {
  const remove = db
    .prepare("DELETE FROM credit_limits WHERE user_id = ?1 AND account_id = ?2 AND from_date = ?3")
    .bind(userId, accountId, fromDate);
  const ids = [cardDateId(accountId, fromDate)];
  await auditedBatch(db, { userId, actor: PERSON, scopes: [{ target: CREDIT_LIMIT_AUDIT, ids }] }, [
    remove,
  ]);
}

/**
 * Lo que entró y salió de las tarjetas `a` que cumplan `which`, sin contar la apertura. Una salida lleva la fecha del
 * corte en que cuenta; una entrada, la suya.
 */
const cardFlowsSql = (which: string) => `
  SELECT a.id AS account_id, 1 AS is_out, ${EFFECTIVE_STATEMENT} AS date, abs(m.cents) AS cents
  FROM accounts a JOIN movements m ON m.user_id = ?1 AND m.account_id = a.id
  WHERE a.user_id = ?1 AND ${which} AND m.date >= a.opening_date
    AND (m.type IN ('expense', 'transfer') OR m.cents < 0)
  UNION ALL
  SELECT a.id, 0, m.date, m.cents
  FROM accounts a JOIN movements m ON m.user_id = ?1 AND m.account_id = a.id
  WHERE a.user_id = ?1 AND ${which} AND m.date >= a.opening_date
    AND m.type IN ('income', 'adjustment') AND m.cents > 0
  UNION ALL
  SELECT a.id, 0, m.date, m.cents
  FROM accounts a JOIN movements m ON m.user_id = ?1 AND m.to_account_id = a.id
  WHERE a.user_id = ?1 AND ${which} AND m.date >= a.opening_date`;

type CardFigures = {
  accountId: string;
  limitCents: number | null;
  /** El último corte ya pasado. `null` sin día de corte o si fue antes de la apertura. */
  statementDate: string | null;
  /** Lo registrado hasta ese corte y lo que entró después. */
  askedCents: number;
  paidCents: number;
  /** Lo que se capturó del banco; sin capturar, `null`. */
  bankCents: number | null;
  dueDate: string | null;
};

/** Lo del último corte de todas las tarjetas de la persona, leído de una vez. */
export async function findCardFigures(
  db: D1Database,
  userId: string,
  today: string,
): Promise<CardFigures[]> {
  const { results } = await db
    .prepare(
      `WITH last_cuts AS (
         SELECT a.id, date(${statementDateSql("?2", "a.statement_day")}, '-1 month') AS date
         FROM accounts a WHERE a.user_id = ?1 AND a.kind = 'credit')
       SELECT a.id AS accountId, ${creditLimitSql("?2")} AS limitCents,
         k.date AS statementDate, cs.bank_cents AS bankCents, cs.due_date AS dueDate,
         COALESCE(SUM(CASE WHEN f.date <= k.date THEN IIF(f.is_out, f.cents, -f.cents) END), 0)
           - a.opening_cents AS askedCents,
         COALESCE(SUM(CASE WHEN NOT f.is_out AND f.date > k.date THEN f.cents END), 0) AS paidCents
       FROM accounts a
       LEFT JOIN last_cuts k ON k.id = a.id AND k.date >= a.opening_date
       LEFT JOIN card_statements cs
         ON cs.user_id = ?1 AND cs.account_id = a.id AND cs.statement_date = k.date
       LEFT JOIN (${cardFlowsSql("a.kind = 'credit'")}) AS f ON f.account_id = a.id
       WHERE a.user_id = ?1 AND a.kind = 'credit'
       GROUP BY a.id`,
    )
    .bind(userId, today)
    .all<CardFigures>();
  return results;
}

type StatementFigures = {
  /** Salidas con corte hasta esta fecha, y las de después. */
  outUntil: number;
  outAfter: number;
  /** Entradas con fecha hasta el corte, y las de después. */
  inUntil: number;
  inAfter: number;
};
type StatementPurchase = CardPurchase & { isHere: number; isNear: number };
type Captured = Omit<StatementCapture, "today" | "minimumCents"> & { minimumCents: number | null };

/** Todo lo que dice la base de un corte, leído de una vez. Sin contar la apertura. */
export async function readStatement(
  db: D1Database,
  userId: string,
  accountId: string,
  date: string,
): Promise<{
  figures: StatementFigures;
  /** Las que cuentan en este corte y son cercanas a él. */
  near: CardPurchase[];
  /** Las que tocaban aquí y cuentan en otro. */
  moved: CardPurchase[];
  captured: Captured | undefined;
}> {
  const [figures, purchases, captured] = await db.batch<
    StatementFigures | StatementPurchase | Captured
  >([
    db
      .prepare(
        `SELECT COALESCE(SUM(CASE WHEN f.is_out AND f.date <= ?3 THEN f.cents END), 0) AS outUntil,
           COALESCE(SUM(CASE WHEN f.is_out AND f.date > ?3 THEN f.cents END), 0) AS outAfter,
           COALESCE(SUM(CASE WHEN NOT f.is_out AND f.date <= ?3 THEN f.cents END), 0) AS inUntil,
           COALESCE(SUM(CASE WHEN NOT f.is_out AND f.date > ?3 THEN f.cents END), 0) AS inAfter
         FROM (${cardFlowsSql("a.id = ?2")}) AS f`,
      )
      .bind(userId, accountId, date),
    db
      .prepare(
        `SELECT m.id, m.date, m.name, m.cents, ${EFFECTIVE_STATEMENT} = ?3 AS isHere,
           m.date >= ?4 AS isNear
         FROM accounts a JOIN movements m ON m.user_id = ?1 AND m.account_id = a.id
         WHERE a.user_id = ?1 AND a.id = ?2 AND m.type IN ('expense', 'transfer')
           AND m.date >= a.opening_date AND m.date > date(?3, '-1 month') AND m.date <= ?3
         ORDER BY ${NEWEST_FIRST}`,
      )
      .bind(userId, accountId, date, addDays(date, -NEAR_STATEMENT_DAYS)),
    db
      .prepare(
        `SELECT bank_cents AS bankCents, due_date AS dueDate, minimum_cents AS minimumCents
         FROM card_statements
         WHERE user_id = ?1 AND account_id = ?2 AND statement_date = ?3`,
      )
      .bind(userId, accountId, date),
  ]);
  const found = (purchases?.results ?? []) as StatementPurchase[];
  const pick = (rows: StatementPurchase[]) =>
    rows.map(({ isHere: _here, isNear: _near, ...purchase }) => purchase);
  return {
    figures: figures?.results[0] as StatementFigures,
    near: pick(found.filter(({ isHere, isNear }) => isHere && isNear)),
    moved: pick(found.filter(({ isHere }) => !isHere)),
    captured: captured?.results[0] as Captured | undefined,
  };
}

/**
 * Capturar otra vez el mismo corte lo corrige. Sin `minimumCents`, como lo manda una app de antes, conserva el que
 * haya mientras quepa en lo que ahora pide el banco. Devuelve si se guardó.
 */
export async function saveStatement(
  db: D1Database,
  userId: string,
  accountId: string,
  date: string,
  { bankCents, dueDate, minimumCents }: Omit<StatementCapture, "today">,
): Promise<boolean> {
  const save = db
    .prepare(
      `INSERT INTO card_statements (user_id, account_id, statement_date, bank_cents, due_date,
         minimum_cents, created_at, updated_at)
       SELECT ?1, a.id, ?3, ?4, ?5, ?7, ?6, ?6 FROM accounts a
       WHERE a.user_id = ?1 AND a.id = ?2 AND a.kind = 'credit'
         AND a.statement_day = CAST(substr(?3, 9) AS INTEGER)
       ON CONFLICT (user_id, account_id, statement_date) DO UPDATE SET
         bank_cents = excluded.bank_cents, due_date = excluded.due_date,
         minimum_cents = CASE WHEN ?8 THEN excluded.minimum_cents
           WHEN card_statements.minimum_cents <= excluded.bank_cents
             THEN card_statements.minimum_cents END,
         updated_at = excluded.updated_at
       RETURNING statement_date`,
    )
    .bind(
      userId,
      accountId,
      date,
      bankCents,
      dueDate,
      Date.now(),
      minimumCents ?? null,
      Number(minimumCents !== undefined),
    );
  const ids = [cardDateId(accountId, date)];
  const [saved] = await auditedBatch(
    db,
    { userId, actor: PERSON, scopes: [{ target: STATEMENT_AUDIT, ids }] },
    [save],
  );
  return Boolean(saved?.results.length);
}

/**
 * Pasa las compras que tocan en el corte `date` al siguiente (`nextDate`), o las regresa al suyo. Todas o ninguna, y
 * repetirlo no cambia nada. No toca `updated_at`: la importación creería que se editó el movimiento.
 */
export async function movePurchases(
  db: D1Database,
  userId: string,
  accountId: string,
  date: string,
  nextDate: string,
  { movementIds, to }: PurchaseMove,
): Promise<boolean> {
  const allowed = `m.user_id = ?1 AND m.id IN (SELECT value FROM json_each(?3))
    AND m.account_id = a.id AND m.date >= a.opening_date AND m.type IN ('expense', 'transfer')
    AND (?4 IS NULL OR (${NATURAL_STATEMENT} = ?5
      AND (m.statement_date IS NULL OR m.statement_date = ?4)))`;
  const ids = [...new Set(movementIds)];
  const move = db
    .prepare(
      `UPDATE movements AS u SET statement_date = ?4
       FROM (SELECT m.id FROM accounts a JOIN movements m ON ${allowed}
             WHERE a.user_id = ?1 AND a.id = ?2 AND a.kind = 'credit'
               AND a.statement_day IS NOT NULL
               AND (SELECT COUNT(*) FROM movements m WHERE ${allowed}) = json_array_length(?3)) AS n
       WHERE u.user_id = ?1 AND u.id = n.id
       RETURNING id`,
    )
    .bind(userId, accountId, JSON.stringify(ids), to === "next" ? nextDate : null, date);
  const [moved] = await auditedBatch(
    db,
    {
      userId,
      actor: PERSON,
      scopes: [{ target: MOVEMENT_AUDIT, ids, action: "move_statement" }],
    },
    [move],
  );
  return Boolean(moved?.results.length);
}
