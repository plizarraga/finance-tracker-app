import type { QueryClient } from "@tanstack/react-query";
import { fetchSession, sessionQuery } from "@/features/auth/api/session.queries";
import { SessionChangedError } from "../device.ts";

/**
 * Le pregunta al servidor si la sesión sigue siendo de `email`: otra pestaña pudo cambiarla, y el dispositivo se
 * guarda en la que haya. Va sin la caché, que puede tener lo de antes o una lectura que ya venía en camino.
 * Lanza `SessionChangedError` si es de otra persona o ya terminó; cualquier otro error es que no se pudo saber.
 */
export async function confirmSession(
  queryClient: QueryClient,
  email: string | undefined,
): Promise<void> {
  const user = await fetchSession();
  if (email && user?.email === email) return;
  // Solo si cambió: una respuesta tardía no debe revivir una sesión que se acaba de cerrar aquí.
  queryClient.setQueryData(sessionQuery.queryKey, user);
  throw new SessionChangedError();
}
