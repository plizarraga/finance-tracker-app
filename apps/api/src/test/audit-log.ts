import { env } from "cloudflare:workers";
import type { TestClient } from "./client.ts";

type StoredRow = {
  actorType: string;
  actorId: string | null;
  action: string;
  targetType: string;
  targetId: string;
  before: string | null;
  after: string | null;
};
type State = Record<string, unknown> | null;
/** Una fila de la bitácora. `who` es `person`, `import` o `assistant:<id>`; `what`, el tipo de objeto y la acción. */
export type AuditEntry = { who: string; what: string; id: string; before: State; after: State };

const parse = (state: string | null) => (state === null ? null : (JSON.parse(state) as State));

/** Lo que la bitácora tiene de una persona, en el orden en que se escribió. Se lee de la base: no hay ruta para verla. */
export async function auditLogOf({ userId }: Pick<TestClient, "userId">): Promise<AuditEntry[]> {
  const { results } = await env.DB.prepare(
    `SELECT actor_type AS actorType, actor_id AS actorId, action, target_type AS targetType,
       target_id AS targetId, before_state AS before, after_state AS after
     FROM audit_logs WHERE user_id = ?1 ORDER BY rowid`,
  )
    .bind(userId)
    .all<StoredRow>();
  return results.map(({ actorType, actorId, action, targetType, targetId, before, after }) => ({
    who: actorId === null ? actorType : `${actorType}:${actorId}`,
    what: `${targetType}.${action}`,
    id: targetId,
    before: parse(before),
    after: parse(after),
  }));
}

/** Hace `action` y devuelve su resultado con lo que agregó a la bitácora de esa persona. */
export async function auditedBy<Result>(
  client: Pick<TestClient, "userId">,
  action: () => Promise<Result>,
): Promise<{ result: Result; added: AuditEntry[] }> {
  const before = await auditLogOf(client);
  const result = await action();
  return { result, added: (await auditLogOf(client)).slice(before.length) };
}
