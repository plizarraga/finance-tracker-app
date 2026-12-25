import { useQuery } from "@tanstack/react-query";
import { CountBadge } from "@/shared/components/CountBadge";
import { assistantsQuery } from "../api/assistants.queries.ts";

/**
 * Cuántos siguen conectados, también con el token caducado. Mientras llega o si falla no se ve nada, y el error se
 * dice al entrar.
 */
export function ConnectedCount() {
  const { data = [] } = useQuery(assistantsQuery);
  const count = data.filter(({ revokedAt }) => revokedAt === null).length;
  return <CountBadge count={count} label={count === 1 ? "conectado" : "conectados"} />;
}
