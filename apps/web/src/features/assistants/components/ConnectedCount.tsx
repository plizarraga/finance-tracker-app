import { useQuery } from "@tanstack/react-query";
import { assistantsQuery } from "../api/assistants.queries.ts";

/**
 * Cuántos siguen conectados, también con el token caducado. Es un extra de la fila que lleva a ellos: sin ninguno,
 * mientras llega o si falla no se ve nada, y el error se dice al entrar.
 */
export function ConnectedCount() {
  const { data = [] } = useQuery(assistantsQuery);
  const count = data.filter(({ revokedAt }) => revokedAt === null).length;
  if (count === 0) return null;
  return (
    <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-icon px-1.5 text-sm font-medium text-foreground">
      <span aria-hidden>{count}</span>
      <span className="sr-only">
        {count} {count === 1 ? "conectado" : "conectados"}
      </span>
    </span>
  );
}
