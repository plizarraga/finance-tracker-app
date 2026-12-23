import { act } from "@testing-library/react";
import { vi } from "vite-plus/test";

export type Handler = (query: Record<string, string>, body: unknown, id: string) => unknown;

/**
 * Una API de mentira: por ruta (`"/movements"`) o por método y ruta (`"DELETE /movements/:id"`), lo que
 * responde. Lo que falla se responde con `fail()`. Devuelve las peticiones, con método si no son `GET`.
 */
export function stubApi(handlers: Record<string, Handler>) {
  const requests: string[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(new URL(input instanceof Request ? input.url : input), init);
    const { pathname, search, searchParams } = new URL(request.url);
    const path = pathname.replace("/api/v1", "");
    const method = request.method === "GET" ? "" : `${request.method} `;
    requests.push(method + path + search);
    const [id = ""] = /[0-9a-f-]{36}/.exec(path) ?? [];
    const handler = handlers[method + path] ?? handlers[method + path.replace(id, ":id")];
    if (!handler) throw new Error(`La prueba no esperaba ${method}${path}`);
    const sent = method ? await request.text() : "";
    const body = await handler(
      Object.fromEntries(searchParams),
      sent ? JSON.parse(sent) : undefined,
      id,
    );
    if (body instanceof Response) return body;
    return body === undefined ? new Response(null, { status: 204 }) : Response.json(body);
  });
  return requests;
}

export const fail = (status = 400, message = "No se pudo.", code = "error") =>
  Response.json({ error: { code, message } }, { status });

/** Sin red: la petición no llega. */
export const offline = (): never => {
  throw new TypeError("Failed to fetch");
};

/** Una respuesta que no llega hasta `release()`: `{ "/movements": page.respond }`. */
export function held(answer?: unknown) {
  const { promise, resolve } = Promise.withResolvers<void>();
  return {
    respond: async () => {
      await promise;
      return answer;
    },
    release: () => act(async () => resolve()),
  };
}
