import type { D1Database } from "@cloudflare/workers-types";

/** La misma base, que hace `action` justo antes de su primer `batch`: lo que otra persona guardó mientras tanto. */
export function beforeBatch(db: D1Database, action: () => Promise<unknown>): D1Database {
  let pending: (() => Promise<unknown>) | undefined = action;
  return new Proxy(db, {
    get(target, key) {
      const value: unknown = Reflect.get(target, key, target);
      if (typeof value !== "function") return value;
      if (key !== "batch") return value.bind(target);
      return async (...statements: unknown[]) => {
        const first = pending;
        pending = undefined;
        await first?.();
        return value.apply(target, statements);
      };
    },
  });
}
