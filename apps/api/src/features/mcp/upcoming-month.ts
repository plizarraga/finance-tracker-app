import type { D1Database } from "@cloudflare/workers-types";
import {
  monthLabel,
  monthNumber,
  nextDueDate,
  type Template,
  TEMPLATE_TYPES,
  type TemplateType,
  toPesos,
} from "contract";
import { findTemplates } from "../templates/templates.repository.ts";
import { findCardsToPay, viewCardToPay } from "./upcoming.ts";
import { type Catalog, inWords, readCatalog, viewTemplate } from "./views.ts";

/**
 * El día de `month` en que toca una plantilla, o `null` si ese mes no toca. Se repite por meses enteros, así que cae
 * una vez cuando mucho. Antes de su siguiente fecha ya se registró o se saltó.
 */
function dueDateIn({ nextDate, repeatMonths, anchorDay }: Template, month: string): string | null {
  if (nextDate === null || repeatMonths === null || anchorDay === null) return null;
  const monthsAhead = monthNumber(month) - monthNumber(nextDate.slice(0, 7));
  if (monthsAhead < 0 || monthsAhead % repeatMonths !== 0) return null;
  return nextDueDate(nextDate, monthsAhead, anchorDay);
}

/** Lo que usa algo archivado no se puede registrar: tampoco cuenta en los avisos (`countDueTemplates`). */
function canRecord(
  { accounts, categories }: Catalog,
  { accountId, toAccountId, categoryId }: Template,
): boolean {
  const used = [accountId, toAccountId, categoryId];
  return ![...accounts, ...categories].some(({ id, archived }) => archived && used.includes(id));
}

const templatesInWords = (count: number) => `${count} ${count === 1 ? "plantilla" : "plantillas"}`;

const TOTAL_WORDS: Record<TemplateType, string> = {
  expense: "de gastos",
  income: "de ingresos",
  transfer: "de transferencias",
};

const inList = new Intl.ListFormat("es", { type: "conjunction" });

/**
 * Lo que falta por registrar y por pagar en un mes. En uno ya terminado, lo que quedó sin registrar. El de hoy dice
 * además lo que sigue pendiente de antes: si no, parecería que no falta nada.
 */
export async function readUpcomingMonth(
  db: D1Database,
  userId: string,
  { month, today }: { month: string; today: string },
) {
  const currentMonth = today.slice(0, 7);
  const isCurrent = month === currentMonth;
  const finished = month < currentMonth;
  const [allTemplates, catalog] = await Promise.all([
    findTemplates(db, userId),
    readCatalog(db, userId),
  ]);
  const cards = (await findCardsToPay(db, userId, catalog.accounts, today)).filter(
    ({ dueDate }) => dueDate.startsWith(month) || (isCurrent && dueDate < month),
  );
  const templates = allTemplates.filter((template) => canRecord(catalog, template));
  const earlierCount = isCurrent
    ? templates.filter(({ nextDate }) => nextDate !== null && nextDate < month).length
    : 0;
  const scheduled = templates
    .flatMap((template) => {
      const date = dueDateIn(template, month);
      return date === null ? [] : { date, template };
    })
    .toSorted((a, b) => a.date.localeCompare(b.date));
  const withAmount = scheduled.filter(({ template }) => template.cents !== null);
  const withoutAmount = scheduled.filter(({ template }) => template.cents === null);
  const centsOf = (type: TemplateType) =>
    withAmount
      .filter(({ template }) => template.type === type)
      .reduce((sum, { template }) => sum + (template.cents ?? 0), 0);
  const view = ({ date, template }: (typeof scheduled)[number]) => ({
    date,
    ...viewTemplate(catalog, template),
  });

  const toRecord = [
    ...TEMPLATE_TYPES.filter((type) => centsOf(type) > 0).map(
      (type) => `${inWords(centsOf(type))} ${TOTAL_WORDS[type]}`,
    ),
    ...(withoutAmount.length > 0 ? [`${templatesInWords(withoutAmount.length)} sin monto`] : []),
  ];
  const todo = [
    toRecord.length > 0 &&
      `${finished ? "quedó sin registrar" : "por registrar"} ${inList.format(toRecord)}`,
    earlierCount > 0 && `${templatesInWords(earlierCount)} de meses anteriores sin registrar`,
    ...cards.map(
      ({ account, remainingCents }) => `${inWords(remainingCents)} por pagar en «${account.name}»`,
    ),
  ].filter(Boolean);
  const nothing = finished
    ? "no quedó nada sin registrar"
    : "no hay nada por registrar ni por pagar";

  return {
    summary: `${monthLabel(month)}: ${todo.length > 0 ? todo.join("; ") : nothing}.`,
    month,
    totals: {
      expenses: toPesos(centsOf("expense")),
      income: toPesos(centsOf("income")),
      transfers: toPesos(centsOf("transfer")),
    },
    templates: withAmount.map(view),
    templates_without_amount: withoutAmount.map(view),
    cards_to_pay: cards.map(viewCardToPay),
  };
}
