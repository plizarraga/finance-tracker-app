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

export const deleteTemplate = (queryClient: QueryClient, id: string) =>
  thenRefresh(queryClient, send(api.templates[":id"].$delete({ param: { id } })));

/** `PUT` la reemplaza completa: `change` parte de cómo está ahora en la API, no de lo que se ve. */
export const changeTemplate = (
  queryClient: QueryClient,
  id: string,
  change: (fresh: Template) => Partial<Template>,
) =>
  thenRefresh(
    queryClient,
    (async () => {
      const templates = await queryClient.fetchQuery({ ...templatesQuery, staleTime: 0 });
      const fresh = templates.find((template) => template.id === id);
      if (!fresh) throw refuse(404, "Esta plantilla ya no existe.");
      return putTemplate(id, templateInput({ ...fresh, ...change(fresh) }));
    })(),
  );

/** Pasa a la fecha que sigue. Repetirlo no salta dos: manda la fecha que se está saltando. */
export const skipTemplate = (queryClient: QueryClient, id: string, dueDate: string) =>
  thenRefresh(
    queryClient,
    (async () => {
      const request = api.templates[":id"].skip.$post({ param: { id }, json: { dueDate } });
      return (await send(request)).json();
    })(),
  );

/** Regresa la fecha saltada, solo si nadie la movió desde entonces. */
export const undoSkip = (queryClient: QueryClient, skipped: Template, dueDate: string) =>
  changeTemplate(queryClient, skipped.id, ({ nextDate }) => {
    // Un «Deshacer» sin respuesta que sí había llegado: ya está como se quería.
    if (nextDate !== skipped.nextDate && nextDate !== dueDate) {
      throw refuse(409, "La plantilla cambió mientras tanto. Revisa su fecha.");
    }
    return { nextDate: dueDate };
  });

/** Un «no» que se decide aquí, con la forma de los de la API. */
export const refuse = (status: number, message: string) =>
  new ApiError(status, { error: { code: "changed_meanwhile", message } });
