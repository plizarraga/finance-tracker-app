import { parseCents, type Template, type TemplateType } from "contract";
import { amountText } from "@/shared/utils/money";

/** Cada cuántos meses, como lo ofrece la lista. */
export const REPEAT_OPTIONS = [
  { value: "0", label: "No" },
  { value: "1", label: "Cada mes" },
  { value: "6", label: "Cada 6 meses" },
  { value: "12", label: "Cada año" },
  { value: "other", label: "Otro" },
];

/** Como se escribe en pantalla: los montos y los meses son texto, y lo que falta va vacío. */
export type TemplateValues = {
  kind: TemplateType;
  name: string;
  amount: string;
  categoryId: string;
  accountId: string;
  toAccountId: string;
  repeat: string;
  months: string;
  nextDate: string;
  note: string;
};

export function valuesOf(template: Partial<Template>): TemplateValues {
  const months = String(template.repeatMonths ?? 0);
  const isListed = REPEAT_OPTIONS.some(({ value }) => value === months);
  return {
    kind: template.type ?? "expense",
    name: template.name ?? "",
    amount: amountText(template.cents ?? null),
    categoryId: template.categoryId ?? "",
    accountId: template.accountId ?? "",
    toAccountId: template.toAccountId ?? "",
    repeat: isListed ? months : "other",
    months: isListed ? "" : months,
    nextDate: template.nextDate ?? "",
    note: template.note ?? "",
  };
}

/** Lo escrito, como lo guarda la API. Sin repetición no lleva fecha. */
export function contentOf(values: TemplateValues) {
  const { kind, amount, repeat, months, nextDate, name, note } = values;
  const repeatMonths = Number(repeat === "other" ? months : repeat) || null;
  const isTransfer = kind === "transfer";
  return {
    type: kind,
    name,
    cents: parseCents(amount),
    categoryId: isTransfer ? null : values.categoryId,
    accountId: values.accountId,
    toAccountId: isTransfer ? values.toAccountId : null,
    repeatMonths,
    nextDate: repeatMonths ? nextDate : null,
    note,
  };
}

type Touched = Partial<Record<keyof TemplateValues, boolean>>;

/** Solo lo que se tocó: lo demás se queda como esté en la API. */
export function changesOf(values: TemplateValues, touched: Touched, fresh: Template) {
  const content = contentOf(values);
  const changes: Partial<Template> = {};
  if (touched.name) changes.name = content.name;
  if (touched.amount) changes.cents = content.cents;
  if (touched.categoryId) changes.categoryId = content.categoryId;
  if (touched.accountId) changes.accountId = content.accountId;
  if (touched.toAccountId) changes.toAccountId = content.toAccountId;
  if (touched.note) changes.note = content.note;
  if (touched.repeat || touched.months || touched.nextDate) {
    changes.repeatMonths = content.repeatMonths;
    // La fecha pudo avanzar mientras se editaba: si no se tocó, vale la de la API.
    changes.nextDate =
      content.repeatMonths && !touched.nextDate && fresh.nextDate
        ? fresh.nextDate
        : content.nextDate;
  }
  return changes;
}
