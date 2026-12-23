import { vi } from "vite-plus/test";

type Handler = (query: Record<string, string>) => unknown;

/** Una API de mentira: por ruta, lo que responde a cada `GET`. Lo que falla se responde con `fail()`. */
export function stubApi(handlers: Record<string, Handler>) {
  const requests: string[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const { pathname, search, searchParams } = new URL(
      input instanceof Request ? input.url : input,
      "http://localhost",
    );
    const path = pathname.replace("/api/v1", "");
    requests.push(path + search);
    const handler = handlers[path];
    if (!handler) throw new Error(`La prueba no esperaba ${path}`);
    const body = await handler(Object.fromEntries(searchParams));
    return body instanceof Response ? body : Response.json(body);
  });
  return requests;
}

export const fail = (status = 400, message = "No se pudo.") =>
  Response.json({ error: { code: "error", message } }, { status });
