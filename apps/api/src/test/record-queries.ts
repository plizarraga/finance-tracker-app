import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";

/** La misma base, y el SQL con los valores de cada sentencia que se prepare en ella, sin repetir. */
export function recordQueries(db: D1Database) {
  const queries = new Map<string, unknown[]>();
  const recording = new Proxy(db, {
    get(target, key) {
      if (key !== "prepare") {
        const value: unknown = Reflect.get(target, key, target);
        return typeof value === "function" ? value.bind(target) : value;
      }
      return (sql: string): D1PreparedStatement => {
        const statement = target.prepare(sql);
        queries.set(sql, []);
        // `bind` devuelve la sentencia original: es la que `batch` sabe leer.
        return new Proxy(statement, {
          get(inner, name) {
            const value: unknown = Reflect.get(inner, name, inner);
            if (typeof value !== "function") return value;
            return (...values: unknown[]) => {
              if (name === "bind") queries.set(sql, values);
              return value.apply(inner, values);
            };
          },
        });
      };
    },
  });
  return { db: recording, queries };
}

/** Las sentencias grabadas que nombran alguna de `tables`; las de la sesión, que son de Better Auth, quedan fuera. */
export const queriesOn = (queries: Map<string, unknown[]>, tables: string[]) =>
  new Map([...queries].filter(([sql]) => new RegExp(`\\b(${tables.join("|")})\\b`).test(sql)));

/** Los pasos que SQLite piensa dar para una sentencia; no la ejecuta. */
export async function explain(
  db: D1Database,
  sql: string,
  values: unknown[] = [],
): Promise<string[]> {
  const { results } = await db
    .prepare(`EXPLAIN QUERY PLAN ${sql}`)
    .bind(...values)
    .all<{ detail: string }>();
  return results.map((row) => row.detail);
}

/** Las consultas que recorren completa alguna de `tables` (nombres o alias), con su plan. */
export async function findScans(
  db: D1Database,
  queries: Map<string, unknown[]>,
  tables: string[],
): Promise<string[]> {
  const scansTable = new RegExp(`\\bSCAN (${tables.join("|")})\\b`);
  const scans: string[] = [];
  for (const [sql, values] of queries) {
    const plan = await explain(db, sql, values);
    if (plan.some((step) => scansTable.test(step))) scans.push(`${sql}\n${plan.join("\n")}`);
  }
  return scans;
}
