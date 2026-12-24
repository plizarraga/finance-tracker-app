import type { D1Database } from "@cloudflare/workers-types";

/** Más alto que el de una IP: así una sola no alcanza a dejar fuera a la dueña de la cuenta. */
export const ACCOUNT_LIMIT = { window: 60, max: 30 };

const accountKey = (email: string) => `account:${email.toLowerCase()}`;

/**
 * Cuenta un intento para la cuenta y dice si todavía cabe. Es una sola sentencia para que dos
 * peticiones a la vez no se cuenten como una. La ventana empieza en el primer intento.
 *
 * Comparte tabla con el límite por IP de Better Auth, que borra las filas con más de una ventana.
 */
export async function tryConsumeAttempt(db: D1Database, email: string): Promise<boolean> {
  const count = await db
    .prepare(
      `INSERT INTO rate_limit (id, key, count, last_request, created_at) VALUES (?1, ?2, 1, ?3, ?3)
       ON CONFLICT (key) DO UPDATE SET
         count = CASE WHEN ?3 - last_request >= ?4 THEN 1 ELSE count + 1 END,
         last_request = CASE WHEN ?3 - last_request >= ?4 THEN ?3 ELSE last_request END
       RETURNING count`,
    )
    .bind(crypto.randomUUID(), accountKey(email), Date.now(), ACCOUNT_LIMIT.window * 1000)
    .first<number>("count");
  return count !== null && count <= ACCOUNT_LIMIT.max;
}

export async function resetAttempts(db: D1Database, email: string): Promise<void> {
  await db.prepare("DELETE FROM rate_limit WHERE key = ?").bind(accountKey(email)).run();
}
