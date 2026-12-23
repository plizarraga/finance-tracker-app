import type { QueryClient } from "@tanstack/react-query";
import type { NewTemplate, Template, TemplateInput } from "contract";
import { ApiError, api, send } from "@/core/http/client";
import { createOnce } from "@/core/http/create-once";
import { thenRefresh } from "@/features/movements/api/movement-writes";
import { templateInput } from "../utils/template-content.ts";
import { templatesQuery } from "./templates.queries.ts";

const putTemplate = async (id: string, json: TemplateInput) =>
  (await send(api.templates[":id"].$put({ param: { id }, json }))).json();

export const createTemplate = (queryClient: QueryClient, id: string, input: TemplateInput) =>
  thenRefresh(
    queryClient,
    createOnce(queryClient, id, input, {
      create: (json) => send(api.templates.$post({ json: json as NewTemplate })),
      replace: putTemplate,
    }),
  );

/** Lo borrado vuelve como estaba: con su día de repetición, su último uso y aunque use algo archivado. */
export const restoreTemplate = (queryClient: QueryClient, template: Template) => {
  const { id, anchorDay, lastUsedAt } = template;
  const json = {
    id,
    restore: true,
    ...templateInput(template),
    ...(anchorDay !== null && { anchorDay }),
    ...(lastUsedAt !== null && { lastUsedAt }),
  };
  return thenRefresh(queryClient, send(api.templates.$post({ json: json as NewTemplate })));
};

export const deleteTemplate = (queryClient: QueryClient, id: string) =>
  thenRefresh(queryClient, send(api.templates[":id"].$delete({ param: { id } })));

/** `PUT` la reemplaza completa: `change` parte de cómo está ahora en la API, no de lo que se ve. */
export const changeTemplate = (
  queryClient: QueryClient,
  id: string,
  /** Sin `anchorDay`, el día en que se repite sale de la fecha. */
  change: (fresh: Template) => Partial<Template>,
) =>
  thenRefresh(
    queryClient,
    (async () => {
      const templates = await queryClient.fetchQuery({ ...templatesQuery, staleTime: 0 });
      const fresh = templates.find((template) => template.id === id);
      if (!fresh) throw changedMeanwhile(404, "Esta plantilla ya no existe.");
      const { anchorDay, ...changes } = change(fresh);
      return putTemplate(id, {
        ...templateInput({ ...fresh, ...changes }),
        ...(typeof anchorDay === "number" && { anchorDay }),
      });
    })(),
  );

/** Pasa a la fecha que sigue, y dice si lo hizo: si ya no toca la fecha que se manda, no salta otra. */
export const skipTemplate = (queryClient: QueryClient, id: string, dueDate: string) =>
  thenRefresh(
    queryClient,
    (async () => {
      const request = api.templates[":id"].skip.$post({ param: { id }, json: { dueDate } });
      return (await send(request)).json();
    })(),
  );

/** Regresa `before` a la fecha que tenía, solo si nadie la movió desde que se saltó a `skippedTo`. */
export const undoSkip = (
  queryClient: QueryClient,
  before: Template,
  skippedTo: Template["nextDate"],
) =>
  changeTemplate(queryClient, before.id, ({ nextDate }) => {
    // Un «Deshacer» sin respuesta que sí había llegado: ya está como se quería.
    if (nextDate !== skippedTo && nextDate !== before.nextDate) {
      throw changedMeanwhile(409, "La plantilla cambió mientras tanto. Revisa su fecha.");
    }
    return { nextDate: before.nextDate, anchorDay: before.anchorDay };
  });

/** Un «no» que se decide aquí, con la forma de los de la API. */
export const changedMeanwhile = (status: number, message: string) =>
  new ApiError(status, { error: { code: "changed_meanwhile", message } });
