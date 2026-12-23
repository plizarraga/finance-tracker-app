import { env } from "cloudflare:workers";

/** Corre un archivo SQL con una sentencia por cada `;` a fin de línea, como lo hace Wrangler. */
export async function runSql(sql: string): Promise<void> {
  const statements = sql.split(/;\n/).filter((s) => s.trim());
  await env.DB.batch(statements.map((s) => env.DB.prepare(s)));
}
