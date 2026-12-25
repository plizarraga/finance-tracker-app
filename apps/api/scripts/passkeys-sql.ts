import { quote } from "./quote.ts";

export type Owner = { id: string; email: string; passkeys: number };

/**
 * Las personas, con cuántas passkeys tienen. Se piden todas y se elige aquí: un correo dentro de la consulta quedaría a la
 * vista en los argumentos de Wrangler.
 */
export const OWNERS_SQL = `SELECT user.id, user.email, COUNT(passkey.id) AS passkeys
  FROM user LEFT JOIN passkey ON passkey.user_id = user.id GROUP BY user.id`;

/** El correo se guarda en minúsculas. */
export const findOwner = (owners: Owner[], email: string): Owner | undefined =>
  owners.find((owner) => owner.email === email.trim().toLowerCase());

/** Borra también la última, que la app no deja eliminar. Como todo SQL directo, no pasa por la bitácora (ADR 0014). */
export const buildResetPasskeysSql = (userId: string): string =>
  `DELETE FROM passkey WHERE user_id = ${quote(userId)};\n`;
