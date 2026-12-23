import type { Assistant } from "contract";

/** Un asistente conectado que solo consulta y todavía no se usa. */
export const buildAssistant = (
  change: Pick<Assistant, "id" | "name"> & Partial<Assistant>,
): Assistant => ({
  canRecord: false,
  timeZone: "America/Hermosillo",
  createdAt: 0,
  lastUsedAt: null,
  revokedAt: null,
  ...change,
});
