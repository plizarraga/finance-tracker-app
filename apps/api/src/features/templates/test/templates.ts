import { type SkippedTemplate, type Template, templateListSchema } from "contract";
import type { TemplateBody, TemplateEditBody } from "contract/test";
import type { TestClient } from "../../../test/client.ts";

/** Las plantillas de una persona, por la API. */
export function createTemplates({ call }: TestClient) {
  const list = async () =>
    templateListSchema.parse((await call("GET", "/templates")).body).templates;

  return {
    list,
    create: (body: TemplateBody) => call<Template>("POST", "/templates", body),
    edit: (id: string, body: TemplateEditBody) => call<Template>("PUT", `/templates/${id}`, body),
    remove: (id: string) => call("DELETE", `/templates/${id}`),
    skip: (id: string, dueDate: string) =>
      call<SkippedTemplate>("POST", `/templates/${id}/skip`, { dueDate }),
    async get(id: string) {
      const found = (await list()).find((t) => t.id === id);
      if (!found) throw new Error("No existe la plantilla de prueba");
      return found;
    },
  };
}
