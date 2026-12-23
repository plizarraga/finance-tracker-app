import type { Ledger } from "../../movements/test/ledger.ts";
import { ledgerTemplates } from "./ledger-templates.ts";
import { createTemplates } from "./templates.ts";

/** Las plantillas de quien lleva ese libro: sus datos, sus llamadas y los atajos que más se repiten. */
export function templatesOf(ledger: Ledger) {
  const data = ledgerTemplates(ledger);
  const templates = createTemplates(ledger.client);
  return {
    ...data,
    ...templates,
    /** Crea una plantilla mensual cuya siguiente fecha es `nextDate`. */
    async createMonthly(nextDate: string) {
      const { status, body } = await templates.create(data.monthly(nextDate));
      if (status !== 201) throw new Error(`No se creó la plantilla de prueba: ${status}`);
      return body;
    },
    nextDateOf: async (id: string) => (await templates.get(id)).nextDate,
  };
}

export type LedgerTemplates = ReturnType<typeof templatesOf>;
