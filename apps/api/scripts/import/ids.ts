import { createHash } from "node:crypto";

/** El mismo contenido da siempre el mismo resultado. */
export const digest = (parts: unknown[]): string =>
  createHash("sha256").update(JSON.stringify(parts)).digest("hex");

function uuid(hex: string, version: 7 | 8): string {
  const variant = ((Number.parseInt(hex.charAt(16), 16) & 3) | 8).toString(16);
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `${version}${hex.slice(13, 16)}`,
    `${variant}${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join("-");
}

/**
 * El `id` de una cuenta, categoría o plantilla, a partir de su nombre. Es un UUID v8, que la app nunca
 * genera: así se sabe cuáles creó la importación.
 */
export const stableId = (...parts: string[]): string => uuid(digest(parts), 8);

export const isStableId = (id: string): boolean => id.charAt(14) === "8";

/** Un UUID v7 cuyo tiempo es `createdAt`: entre los registrados a la misma hora desempata el `id`. */
export const timedId = (createdAt: number, importRef: string): string =>
  uuid(createdAt.toString(16).padStart(12, "0") + importRef, 7);
