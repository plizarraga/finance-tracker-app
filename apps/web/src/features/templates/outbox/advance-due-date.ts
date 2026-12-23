import { nextDueDate, type Template } from "contract";
import type { QueuedMovement } from "./outbox-storage.ts";

/**
 * La plantilla con las fechas que ya se cumplieron en este teléfono, como la dejará el servidor (ADR 0004): solo
 * avanza si la fecha registrada es la que toca. Si ya había llegado, no se mueve otra vez.
 */
export function advanceDueDate(template: Template, queue: readonly QueuedMovement[]): Template {
  let { nextDate } = template;
  const { repeatMonths, anchorDay } = template;
  if (nextDate === null || repeatMonths === null || anchorDay === null) return template;
  for (const { content } of queue) {
    if (content.templateId === template.id && content.templateDueDate === nextDate) {
      nextDate = nextDueDate(nextDate, repeatMonths, anchorDay);
    }
  }
  return nextDate === template.nextDate ? template : { ...template, nextDate };
}
