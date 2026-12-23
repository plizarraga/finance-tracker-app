import type { Category, Template, TemplateType } from "contract";
import type { AccountName } from "@/features/accounts/api/account-names";
import { type MovementContent, movementInput } from "@/features/movements/api/movement-writes";
import { movementFrom } from "../utils/template-content.ts";
import { keypadCents, keypadText } from "./keypad.ts";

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
};

type Lists = { accounts: AccountName[]; categories: Category[] };

/** Con qué abre. Lo archivado queda vacío: hay que elegir otro. */
export function initialValues(template: Template | undefined, lists: Lists): CaptureValues {
  const active = (list: readonly { id: string; archived: boolean }[], id?: string | null) =>
    list.some((one) => one.id === id && !one.archived) ? (id ?? "") : "";
  return {
    kind: template?.type ?? "expense",
    name: template?.name ?? "",
    amount: keypadText(template?.cents ?? null),
    accountId: active(lists.accounts, template?.accountId),
    toAccountId: active(lists.accounts, template?.toAccountId),
    categoryId: active(lists.categories, template?.categoryId),
    date: "",
  };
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
  const { kind: type, amount, ...rest } = values;
  const changes = { ...rest, cents: keypadCents(amount) };
  return template
    ? movementFrom(template, today, changes)
    : movementInput({ ...changes, type, note: "" });
}
