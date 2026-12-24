import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { sessionQuery } from "@/features/auth/api/session.queries";
import { advanceDueDate } from "../outbox/advance-due-date.ts";
import { useOutbox } from "../outbox/useOutbox.ts";
import { templatesQuery } from "./templates.queries.ts";

/** Las plantillas contando lo que aún no se envía: la que ya se registró no vuelve a tocar. */
export function useTemplateList() {
  // Las barras la usan en toda pantalla. Sin sesión no se pide: el 401 borra lo que hay en memoria, y eso la
  // volvería a pedir sin fin.
  const { data: user } = useQuery({ ...sessionQuery, enabled: false });
  const query = useQuery({ ...templatesQuery, enabled: user !== null });
  const { queue } = useOutbox();
  const data = useMemo(
    () => query.data?.map((template) => advanceDueDate(template, queue)),
    [query.data, queue],
  );
  return { ...query, data };
}
