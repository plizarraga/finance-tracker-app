import type { RateLimit } from "@cloudflare/workers-types";

/**
 * Un doble del binding de Rate Limiting que cuenta exacto por llave, para llegar al límite sin depender de la cuenta
 * aproximada de Cloudflare. `keys` dice con qué llaves se le preguntó.
 */
export function callLimitOf(initialLimit: number) {
  let limit = initialLimit;
  const counts = new Map<string, number>();
  const keys: string[] = [];
  const binding: RateLimit = {
    limit: async ({ key }) => {
      keys.push(key);
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      return { success: count <= limit };
    },
  };
  /** Cambia el límite desde la siguiente llamada, como cuando pasa el minuto. */
  const setLimit = (next: number) => {
    limit = next;
  };
  return { binding, keys, setLimit };
}

/** Un binding que falla, como si Cloudflare no respondiera. */
export const brokenCallLimit: RateLimit = {
  limit: () => Promise.reject(new Error("rate limiter unavailable")),
};
