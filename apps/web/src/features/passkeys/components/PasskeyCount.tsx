import { useQuery } from "@tanstack/react-query";
import { CountBadge } from "@/shared/components/CountBadge";
import { passkeysQuery } from "../api/passkeys.queries.ts";

/** Cuántas passkeys tiene la persona. Mientras llega o si falla no se ve nada, y el error se dice al entrar. */
export function PasskeyCount() {
  const { data = [] } = useQuery(passkeysQuery);
  return <CountBadge count={data.length} label={data.length === 1 ? "creada" : "creadas"} />;
}
