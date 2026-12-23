import {
  buildNewTemplate,
  type ExpenseBody,
  type ExpenseTemplateBody,
  uniqueId,
} from "contract/test";
import type { Ledger } from "../../movements/test/ledger.ts";

/** Las plantillas de siempre sobre las cuentas del libro, y el movimiento que sale de ellas. */
export const ledgerTemplates = ({ bank, food, expense }: Ledger) => {
  const template = (change: Partial<ExpenseTemplateBody> = {}) =>
    buildNewTemplate({
      name: "Celular",
      cents: 30_000,
      accountId: bank,
      categoryId: food,
      ...change,
    });
  return {
    template,
    monthly: (nextDate: string, change: Partial<ExpenseTemplateBody> = {}) =>
      template({ repeatMonths: 1, nextDate, ...change }),
    /** El movimiento que manda la app al registrar con la plantilla `templateId`. */
    use: (templateId: string, templateDueDate?: string, change: Partial<ExpenseBody> = {}) => {
      const { id = uniqueId() } = change;
      return { ...expense({ templateId, templateDueDate, ...change }), id };
    },
  };
};
