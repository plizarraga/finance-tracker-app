import { readdirSync, readFileSync } from "node:fs";
import type { D1Database } from "@cloudflare/workers-types";
import { getPlatformProxy } from "wrangler";

/** Corre `use` con una D1 local ya migrada y con un usuario inventado, que vive solo en memoria. */
export async function withMemoryD1<Result>(
  use: (db: D1Database, userId: string) => Promise<Result>,
): Promise<Result> {
  const { env, dispose } = await getPlatformProxy<{ DB: D1Database }>({
    persist: false,
    remoteBindings: false,
  });
  try {
    const { DB: db } = env;
    const files = readdirSync("migrations").filter((file) => file.endsWith(".sql"));
    for (const file of files.toSorted()) {
      const sql = readFileSync(`migrations/${file}`, "utf8");
      await db.batch(sql.split("--> statement-breakpoint").map((part) => db.prepare(part)));
    }
    const userId = "memoria";
    await db
      .prepare(
        `INSERT INTO user (id, name, email, email_verified, created_at, updated_at)
         VALUES (?1, 'Memoria', 'memoria@example.com', 1, 0, 0)`,
      )
      .bind(userId)
      .run();
    return await use(db, userId);
  } finally {
    await dispose();
  }
}
