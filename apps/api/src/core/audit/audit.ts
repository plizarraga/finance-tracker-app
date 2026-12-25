import type { D1Database, D1PreparedStatement, D1Result } from "@cloudflare/workers-types";

/*
 * La bitácora: quién cambió qué, con el antes y el después (ADR 0014). `auditedBatch` anota cómo está cada objeto antes
 * de escribir, y al final guarda una fila por cada uno que quedó distinto, todo en el mismo `batch`. Compara lo guardado
 * en vez de repetir las condiciones de cada escritura: un rechazo, un reintento o un guardado igual no dejan fila.
 */

/** Lo que se registra. Es una lista cerrada; no va como `CHECK`, porque sumar una obligaría a rehacer la tabla. */
export type AuditAction =
  // Salen solas de comparar: no había nada, quedó distinto o ya no está.
  | "create"
  | "edit"
  | "delete"
  // Las nombra quien escribe.
  | "archive"
  | "restore"
  | "skip"
  | "undo"
  | "move_statement"
  | "close"
  | "reopen"
  | "change_token"
  | "disconnect";

export type AuditTargetType =
  | "movement"
  | "account"
  | "category"
  | "template"
  | "credit_limit"
  | "card_statement"
  | "closing_answer"
  | "month_closing"
  | "assistant"
  | "passkey";

export type AuditActor =
  | { type: "person" }
  | { type: "import" }
  | { type: "assistant"; id: string };
export const PERSON: AuditActor = { type: "person" };

/** Cómo leer un objeto para la bitácora. Lo define su dominio, en `<dominio>-audit.ts`, con las columnas de su tabla. */
export type AuditTarget = {
  type: AuditTargetType;
  /** Su tabla, con alias si `state` lo usa. */
  table: string;
  /** SQL de su id; con llave compuesta, las partes unidas con `/`. */
  id: string;
  /** SQL de cómo es, en JSON y con el dinero en centavos. Sin secretos, y sin lo que cambia solo, como `updated_at`. */
  state: string;
  /** Condición de las filas que cuentan como existentes. */
  exists?: string;
};

/** Qué objetos puede cambiar la escritura: por su id, o todos los que cumplen `where` antes o después. */
export type AuditScope = { target: AuditTarget; action?: AuditAction } & (
  | { ids: string[] }
  | { where: string }
);

type Audit = { userId: string; actor: AuditActor; scopes: AuditScope[] };

/** Un valor de SQL como booleano de JSON. */
export const jsonBoolean = (condition: string) =>
  `json(CASE WHEN ${condition} THEN 'true' ELSE 'false' END)`;

/** Los objetos de `scope`, con su id y cómo son ahora. `?1` es el usuario y `?2`, los ids en JSON. */
const currentStates = ({ target, ...scope }: AuditScope) => `
  SELECT ${target.id} AS target_id, ${target.state} AS state FROM ${target.table}
  WHERE user_id = ?1 AND ${target.exists ?? "true"}
    AND ${"where" in scope ? scope.where : `${target.id} IN (SELECT value FROM json_each(?2))`}`;

/** Hace `statements` en un `batch`, junto con su bitácora, y devuelve solo los resultados de ellas. */
export async function auditedBatch<Row>(
  db: D1Database,
  { userId, actor, scopes }: Audit,
  statements: D1PreparedStatement[],
): Promise<D1Result<Row>[]> {
  const now = Date.now();
  const idsOf = (scope: AuditScope) => ("ids" in scope ? JSON.stringify(scope.ids) : null);

  const drafts = scopes.map((scope) =>
    db
      .prepare(
        `INSERT INTO audit_drafts (user_id, target_type, target_id, before_state)
         SELECT ?1, ?3, current.target_id, current.state FROM (${currentStates(scope)}) AS current`,
      )
      .bind(userId, idsOf(scope), scope.target.type),
  );
  const logs = scopes.map((scope) =>
    db
      .prepare(
        `INSERT INTO audit_logs (user_id, id, actor_type, actor_id, action, target_type, target_id,
           before_state, after_state, created_at)
         SELECT ?1, lower(hex(randomblob(16))), ?4, ?5,
           COALESCE(?6, CASE WHEN n.before IS NULL THEN 'create' WHEN n.after IS NULL THEN 'delete'
             ELSE 'edit' END),
           ?3, n.target_id, n.before, n.after, ?7
         FROM (
           SELECT both.target_id, MAX(both.before) AS before, MAX(both.after) AS after
           FROM (
             SELECT target_id, before_state AS before, NULL AS after FROM audit_drafts
             WHERE user_id = ?1 AND target_type = ?3
             UNION ALL
             SELECT current.target_id, NULL, current.state FROM (${currentStates(scope)}) AS current
           ) AS both
           GROUP BY both.target_id) AS n
         WHERE n.before IS NOT n.after`,
      )
      .bind(
        userId,
        idsOf(scope),
        scope.target.type,
        actor.type,
        actor.type === "assistant" ? actor.id : null,
        scope.action ?? null,
        now,
      ),
  );
  const clear = db.prepare("DELETE FROM audit_drafts WHERE user_id = ?1").bind(userId);

  const results = await db.batch<Row>([...drafts, ...statements, ...logs, clear]);
  return results.slice(drafts.length, drafts.length + statements.length);
}

/** Para lo que solo escribe la persona, de un objeto a la vez: `auditedBatch` con lo que no cambia ya puesto. */
export const personWriter =
  <Row>(target: AuditTarget) =>
  (
    db: D1Database,
    userId: string,
    id: string,
    statements: D1PreparedStatement[],
    action?: AuditAction,
  ) =>
    auditedBatch<Row>(
      db,
      { userId, actor: PERSON, scopes: [{ target, ids: [id], action }] },
      statements,
    );
