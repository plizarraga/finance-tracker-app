import { normalizeText, type Template, type TemplateInput } from "contract";
import { type MovementContent, movementInput } from "@/features/movements/api/movement-writes";
import { dueDateOf } from "./template-phrases.ts";

/** La plantilla como la pide la API: cada tipo, solo con lo suyo. */
export function templateInput(template: Omit<Template, "id" | "lastUsedAt" | "anchorDay">) {
  const { type, cents, accountId, pinned, repeatMonths, nextDate } = template;
  const common = {
    name: template.name.trim(),
    cents,
    accountId,
    note: template.note.trim(),
    pinned,
    repeatMonths,
    nextDate,
  };
  const input: TemplateInput =
    type === "transfer"
      ? { type, toAccountId: template.toAccountId ?? "", ...common }
      : { type, categoryId: template.categoryId ?? "", ...common };
  return input;
}

/** Lo que se puede cambiar al registrar con una plantilla, sin cambiarla a ella. */
type Changes = Partial<
  Pick<Template, "name" | "cents" | "accountId" | "toAccountId" | "categoryId"> & { date: string }
>;

/** El movimiento que sale de una plantilla. Si ya tocaba, lleva la fecha que cumple. */
export function movementFrom(
  template: Template,
  today: string,
  changes: Changes = {},
): MovementContent {
  const dueDate = dueDateOf(template, today);
  const { cents, ...fields } = { ...template, date: today, ...changes };
  return {
    ...movementInput({ ...fields, cents: cents ?? 0 }),
    templateId: template.id,
    ...(dueDate && { templateDueDate: dueDate }),
  };
}

type Archivable = { id: string; archived: boolean };

/** Usa una cuenta o una categoría archivada: antes de registrar hay que elegir otra. */
export function hasArchived(template: Template, references: readonly Archivable[]): boolean {
  const used = [template.accountId, template.toAccountId, template.categoryId];
  return references.some(({ id, archived }) => archived && used.includes(id));
}

export function matchesSearch({ name }: Pick<Template, "name">, text: string): boolean {
  const normalized = normalizeText(name);
  return normalizeText(text)
    .split(" ")
    .every((word) => normalized.includes(word));
}
