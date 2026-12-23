import {
  type Account,
  type Category,
  createMovementSchema,
  createTemplateSchema,
  type Movement,
  nextDueDate,
  skipTemplateSchema,
  type Template,
  updateTemplateSchema,
} from "contract";
import { fireEvent } from "@testing-library/react";
import { buildMovement } from "@/features/movements/test/movement.factory";
import { signedInApi } from "@/test/signed-in-api";
import { fail, type Handler, offline, stubApi } from "@/test/stub-api";
import { ACCOUNTS, CATEGORIES } from "./december-templates.ts";
import { buildTemplate } from "./template.factory.ts";

/** Lo que se escribe: registrar un movimiento, editarlo o borrarlo, y lo que se hace con una plantilla. */
type WriteRoute = "record" | "edit" | "unrecord" | "create" | "update" | "remove" | "skip";
type Body = Record<string, unknown>;
export type TemplateApiOptions = {
  templates?: Template[];
  accounts?: Account[];
  categories?: Category[];
  /** El último movimiento de cada tipo, de donde sale la cuenta que se propone. Una función decide cuándo llega. */
  last?: Record<string, Movement | (() => unknown)>;
  /** Cuánto se ha usado cada categoría. */
  totals?: () => unknown;
};

/** Como sale en la lista: con todos sus campos. */
const asMovement = (body: Body) =>
  buildMovement({ categoryId: null, templateId: null, templateDueDate: null, ...body });

/** Las plantillas de mentira: guarda lo que se le manda, y se puede caer, tardar o rechazar algo. */
export function templateApi(options: TemplateApiOptions = {}) {
  let { templates = [], accounts = ACCOUNTS } = options;
  const { categories = CATEGORIES, last = {} } = options;
  const { totals = () => ({ totals: [] }) } = options;
  let isDown = false;
  let isOnline = true;
  /** Los movimientos en la base: uno por `id`, como en la API. */
  const stored = new Map<string, Body>();
  const sent: { route: WriteRoute; body: Body }[] = [];
  const nextAnswers: Partial<Record<WriteRoute, (body: unknown) => unknown>> = {};

  /** Como la API: repetir el mismo no lo duplica, y con otro contenido no pisa el que está. */
  function record(body: unknown) {
    const movement = body as Body & { id: string };
    const old = stored.get(movement.id);
    if (old && JSON.stringify(old) !== JSON.stringify(movement)) {
      return fail(409, "Ese id ya se usó.", "id_already_used");
    }
    stored.set(movement.id, movement);
    return { movement };
  }

  /** Guarda lo que llegó tal cual: el esquema solo comprueba que la API lo aceptaría. */
  function write(route: WriteRoute, body: unknown, respond: () => unknown) {
    sent.push({ route, body: body as Body });
    const answer = nextAnswers[route];
    delete nextAnswers[route];
    return answer ? answer(body) : respond();
  }
  const replace = (id: string, change: (old: Template) => Template) => {
    templates = templates.map((old) => (old.id === id ? change(old) : old));
    return templates.find((template) => template.id === id);
  };

  const handlers: Record<string, Handler> = {
    ...signedInApi({ accounts: () => accounts, categories: () => categories }),
    "/templates": () => (isDown ? fail(400, "No se pudo leer.") : { templates }),
    "/movements": async ({ type = "" }) => {
      if (!type) return { movements: [...stored.values()].map(asMovement), nextCursor: null };
      const found = last[type];
      const movement = typeof found === "function" ? await found() : found;
      return { movements: movement ? [movement] : [], nextCursor: null };
    },
    "/movements/totals": totals,
    "POST /movements": (_, body) => {
      createMovementSchema.parse(body);
      return write("record", body, () => record(body));
    },
    "PUT /movements/:id": (_, body, id) =>
      write("edit", body, () => {
        const edited = { ...stored.get(id), ...(body as Body) };
        stored.set(id, edited);
        return asMovement(edited);
      }),
    "DELETE /movements/:id": (_, __, id) =>
      write("unrecord", { id }, () => {
        stored.delete(id);
        return undefined;
      }),
    "POST /auth/sign-out": () => undefined,
    "POST /templates": (_, body) => {
      createTemplateSchema.parse(body);
      return write("create", body, () => {
        const created = { ...buildTemplate(), ...(body as Partial<Template>) };
        templates = [...templates, created];
        return created;
      });
    },
    "PUT /templates/:id": (_, body, id) => {
      const input = updateTemplateSchema.parse(body);
      return write("update", body, () => replace(id, (old) => ({ ...old, ...input }) as Template));
    },
    "DELETE /templates/:id": (_, __, id) =>
      write("remove", { id }, () => {
        templates = templates.filter((template) => template.id !== id);
        return undefined;
      }),
    "POST /templates/:id/skip": (_, body, id) => {
      const { dueDate } = skipTemplateSchema.parse(body);
      return write("skip", body, () => ({
        skipped: true,
        template: replace(id, (old) => ({
          ...old,
          nextDate: nextDueDate(dueDate, old.repeatMonths ?? 1, old.anchorDay ?? 1),
        })),
      }));
    },
  };
  const requests = stubApi(
    Object.fromEntries(
      Object.entries(handlers).map(([path, handler]) => [
        path,
        (...request: Parameters<Handler>) => (isOnline ? handler(...request) : offline()),
      ]),
    ),
  );

  return {
    requests,
    /** Los movimientos que quedaron en la base. */
    stored: () => [...stored.values()],
    /** El movimiento llega a la base, pero no la respuesta al teléfono. */
    loseNextAnswer: () => {
      nextAnswers.record = (body) => {
        record(body);
        return offline();
      };
    },
    /** Se corta la red: ninguna petición llega. */
    disconnect: () => {
      isOnline = false;
    },
    /** Vuelve la red, y el teléfono lo avisa. */
    reconnect: () => {
      isOnline = true;
      fireEvent(window, new Event("online"));
    },
    /** Lo que se mandó a esa ruta, en orden. */
    bodies: (route: WriteRoute) =>
      sent.filter((one) => one.route === route).map(({ body }) => body),
    /** Lo siguiente que se mande a esa ruta responde eso, en vez de lo suyo: `fail()` u `offline`. */
    answerNext: (route: WriteRoute, respond: (body: unknown) => unknown) => {
      nextAnswers[route] = respond;
    },
    /** Lo siguiente que se registre no se confirma hasta que se llame lo que devuelve. */
    holdNextRecord: () => {
      let release = () => {};
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      nextAnswers.record = async (body) => {
        await held;
        return record(body);
      };
      return () => release();
    },
    /** Las plantillas cambian desde otro lado, como otro teléfono. */
    changeTemplates: (changed: Template[]) => {
      templates = changed;
    },
    /** Las cuentas cambian desde otro lado: se archiva una o aparece otra. */
    changeAccounts: (changed: Account[]) => {
      accounts = changed;
    },
    /** Desde aquí leer las plantillas falla. */
    goDown: () => {
      isDown = true;
    },
    comeBack: () => {
      isDown = false;
    },
  };
}
