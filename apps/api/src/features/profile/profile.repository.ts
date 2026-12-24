import type { D1Database } from "@cloudflare/workers-types";

export async function findPhoto(
  db: D1Database,
  userId: string,
): Promise<Uint8Array<ArrayBuffer> | undefined> {
  // D1 entrega los bytes como una lista de números.
  const jpeg = await db
    .prepare("SELECT jpeg FROM profile_photos WHERE user_id = ?1")
    .bind(userId)
    .first<number[]>("jpeg");
  return jpeg ? new Uint8Array(jpeg) : undefined;
}

export async function savePhoto(db: D1Database, userId: string, jpeg: ArrayBuffer): Promise<void> {
  await db
    .prepare(
      `INSERT INTO profile_photos (user_id, jpeg, created_at, updated_at) VALUES (?1, ?2, ?3, ?3)
       ON CONFLICT (user_id) DO UPDATE SET jpeg = excluded.jpeg, updated_at = excluded.updated_at`,
    )
    .bind(userId, jpeg, Date.now())
    .run();
}

export async function deletePhoto(db: D1Database, userId: string): Promise<void> {
  await db.prepare("DELETE FROM profile_photos WHERE user_id = ?1").bind(userId).run();
}
