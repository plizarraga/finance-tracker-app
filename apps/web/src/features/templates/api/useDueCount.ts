import { useToday } from "@/shared/hooks/useToday";
import { dueDateOf } from "../utils/template-phrases.ts";
import { useTemplateList } from "./useTemplateList.ts";

/** Cuántas plantillas tocan hoy o están atrasadas; `undefined` mientras no se sabe, o si no cargan. */
export function useKnownDueCount(): number | undefined {
  const today = useToday();
  const { data } = useTemplateList();
  return data?.filter((template) => dueDateOf(template, today)).length;
}

/** Lo mismo para enseñarlo en la pantalla: mientras no se sabe, ninguna. */
export const useDueCount = (): number => useKnownDueCount() ?? 0;
