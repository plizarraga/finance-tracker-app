import type { Category, Template, TemplateType } from "contract";
import type { AccountName } from "@/features/accounts/api/account-names";
import { type MovementContent, movementInput } from "@/features/movements/api/movement-writes";
import { activeId } from "@/shared/utils/active-options";
import { movementFrom } from "../utils/template-content.ts";
import type { QueuedMovement } from "../outbox/outbox-storage.ts";
import { keypadCents, keypadText } from "@/shared/utils/keypad";

/** Lo que se captura. */
export type CaptureValues = {
  kind: TemplateType;
  name: string;
  /** Tal como se teclea: «845.». */
  amount: string;
  /** Vacías, las que se proponen. */
  accountId: string;
  toAccountId: string;
  categoryId: string;
  /** Vacía es hoy, aunque la pantalla se quede abierta de un día a otro. */
  date: string;
  /** La fecha de la plantilla que se adelanta aunque falte más de una semana. Vacía, ninguna. */
  earlyDate: string;
};

type Lists = { accounts: AccountName[]; categories: Category[] };

/** Lo que ya se sabe del movimiento: lo de su plantilla, o lo que pide la pantalla de la que se viene. */
type Known = Pick<Template, "type"> & Partial<Template> & { date?: string };

/** Con qué abre. Lo archivado queda vacío: hay que elegir otro. */
export function initialValues(known: Known | undefined, lists: Lists): CaptureValues {
  return {
    kind: known?.type ?? "expense",
    name: known?.name ?? "",
    amount: keypadText(known?.cents ?? null),
    accountId: activeId(lists.accounts, known?.accountId),
    toAccountId: activeId(lists.accounts, known?.toAccountId),
    categoryId: activeId(lists.categories, known?.categoryId),
    date: known?.date ?? "",
    earlyDate: "",
  };
}

/** Con qué se abre uno que hay que corregir. */
export function startFrom({ content }: QueuedMovement): Known | undefined {
  // Un ajuste no se registra desde aquí.
  return content.type === "adjustment" ? undefined : { ...content, type: content.type };
}

/** Lo que falta elegir antes de guardar. */
export function missingChoice(values: CaptureValues) {
  if (!values.accountId) return "account";
  if (values.kind === "transfer") return values.toAccountId ? undefined : "destination";
  return values.categoryId ? undefined : "category";
}

/** El movimiento por guardar. `values` ya trae cuentas y fecha. */
export function captureContent(
  values: CaptureValues,
  template: Template | undefined,
  today: string,
): MovementContent {
  const { kind: type, amount, earlyDate, ...rest } = values;
  const changes = { ...rest, cents: keypadCents(amount) };
  return template
    ? movementFrom(template, today, changes, earlyDate)
    : movementInput({ ...changes, type, note: "" });
}

/** Uno que no se aceptó, corregido: conserva su nota y, si sigue siendo del mismo tipo, la plantilla de la que vino. */
export function correctedContent(
  values: CaptureValues,
  { content, rejection }: QueuedMovement,
): MovementContent {
  const { kind: type, amount, ...rest } = values;
  const { templateId, templateDueDate, note } = content;
  const input = movementInput({ ...rest, type, cents: keypadCents(amount), note });
  if (!templateId || type !== content.type || rejection?.code === "template_not_found") {
    return input;
  }
  // Si alguien más ya cumplió esa fecha, este se guarda como uno más.
  const isDateTaken = rejection?.code === "template_already_recorded";
  return { ...input, templateId, ...(templateDueDate && !isDateTaken && { templateDueDate }) };
}
