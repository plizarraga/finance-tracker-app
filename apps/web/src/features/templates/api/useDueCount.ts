import { useToday } from "@/shared/hooks/useToday";
import { dueDateOf } from "../utils/template-phrases.ts";
import { useTemplateList } from "./useTemplateList.ts";

/** Cuántas plantillas tocan hoy o están atrasadas. Mientras no se sabe, o si no cargan, ninguna. */
export function useDueCount(): number {
  const today = useToday();
  const { data = [] } = useTemplateList();
  return data.filter((template) => dueDateOf(template, today)).length;
}
