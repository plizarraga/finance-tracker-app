import { type Movement, type SkippedTemplate, type Template, templateListSchema } from "contract";
import type { Ledger } from "../../movements/test/ledger.ts";

/** Atajos para usar las plantillas de una persona por la API, sobre sus cuentas inventadas. */
export function createTemplates(my: Ledger) {
  const { call } = my.client;
  const template = (change: object = {}) => ({
    type: "expense",
    name: "Celular",
    cents: 30_000,
    accountId: my.bank,
    categoryId: my.food,
    ...change,
  });
  const monthly = (nextDate: string, change: object = {}) =>
    template({ repeatMonths: 1, nextDate, ...change });

  return {
    template,
    monthly,
    create: (body: object) => call<Template>("POST", "/templates", body),
    edit: (id: string, body: object) => call<Template>("PUT", `/templates/${id}`, body),
    remove: (id: string) => call("DELETE", `/templates/${id}`),
    skip: (id: string, dueDate: string) =>
      call<SkippedTemplate>("POST", `/templates/${id}/skip`, { dueDate }),
    async list() {
      return templateListSchema.parse((await call("GET", "/templates")).body).templates;
    },
    async get(id: string) {
      const found = (await this.list()).find((t) => t.id === id);
      if (!found) throw new Error("No existe la plantilla de prueba");
      return found;
    },
    /** El movimiento que manda la app al registrar con la plantilla `templateId`. */
    use: (templateId: string, templateDueDate?: string, change: object = {}) =>
      my.expense({ id: crypto.randomUUID(), templateId, templateDueDate, ...change }) as {
        id: string;
      } & Partial<Movement>,
  };
}
