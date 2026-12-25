import type { D1Database } from "@cloudflare/workers-types";
import type { Passkey, PasskeyDevice } from "contract";
import { personWriter } from "../../core/audit/audit.ts";
import { PASSKEY_AUDIT } from "./passkey-audit.ts";
import { providerOf } from "./passkey-providers.ts";

type PasskeyRow = Pick<Passkey, "id" | "device" | "createdAt"> & { aaguid: string | null };

/** Lo que manda el plugin al crear una, con sus nombres. */
export type VerifiedPasskey = {
  userId: string;
  name?: PasskeyDevice;
  publicKey: string;
  credentialID: string;
  counter: number;
  deviceType: string;
  backedUp: boolean;
  transports?: string;
  aaguid?: string;
  createdAt: Date;
};

const SELECT_PASSKEYS =
  "SELECT id, device, aaguid, created_at AS createdAt FROM passkey WHERE user_id = ?1";

const writeAudited = personWriter<PasskeyRow>(PASSKEY_AUDIT);

export async function findPasskeys(db: D1Database, userId: string): Promise<Passkey[]> {
  const { results } = await db
    .prepare(`${SELECT_PASSKEYS} ORDER BY created_at, id`)
    .bind(userId)
    .all<PasskeyRow>();
  return results.map(({ aaguid, ...row }) => ({ ...row, provider: providerOf(aaguid) }));
}

export async function hasPasskey(db: D1Database, userId: string): Promise<boolean> {
  const found = await db
    .prepare("SELECT 1 FROM passkey WHERE user_id = ?1 LIMIT 1")
    .bind(userId)
    .first();
  return found !== null;
}

/** Devuelve si la guardó: no lo hace si ya hay una con esa credencial, de quien sea. */
export async function insertPasskey(
  db: D1Database,
  id: string,
  passkey: VerifiedPasskey,
): Promise<boolean> {
  const [inserted] = await writeAudited(db, passkey.userId, id, [
    db
      .prepare(
        `INSERT INTO passkey (user_id, id, device, public_key, credential_id, counter, device_type,
           backed_up, transports, aaguid, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
         ON CONFLICT (credential_id) DO NOTHING RETURNING id`,
      )
      .bind(
        passkey.userId,
        id,
        passkey.name ?? null,
        passkey.publicKey,
        passkey.credentialID,
        passkey.counter,
        passkey.deviceType,
        Number(passkey.backedUp),
        passkey.transports ?? null,
        passkey.aaguid ?? null,
        passkey.createdAt.getTime(),
      ),
  ]);
  return Boolean(inserted?.results.length);
}

/** La borra, salvo que sea la única. Devuelve si sigue ahí. */
export async function deletePasskey(db: D1Database, userId: string, id: string): Promise<boolean> {
  const [, found] = await writeAudited(db, userId, id, [
    db
      .prepare(
        `DELETE FROM passkey WHERE user_id = ?1 AND id = ?2
           AND EXISTS (SELECT 1 FROM passkey AS other WHERE other.user_id = ?1 AND other.id <> ?2)`,
      )
      .bind(userId, id),
    db.prepare(`${SELECT_PASSKEYS} AND id = ?2`).bind(userId, id),
  ]);
  return Boolean(found?.results.length);
}
