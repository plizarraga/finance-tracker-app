import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { advanceDueDate } from "../outbox/advance-due-date.ts";
import { useOutbox } from "../outbox/useOutbox.ts";
import { templatesQuery } from "./templates.queries.ts";

/** Las plantillas contando lo que aún no se envía: la que ya se registró no vuelve a tocar. */
export function useTemplateList() {
  const query = useQuery(templatesQuery);
  const { queue } = useOutbox();
  const data = useMemo(
    () => query.data?.map((template) => advanceDueDate(template, queue)),
    [query.data, queue],
  );
  return { ...query, data };
}
