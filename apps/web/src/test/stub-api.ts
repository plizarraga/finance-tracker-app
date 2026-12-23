import { vi } from "vite-plus/test";

type Handler = (query: Record<string, string>, body?: unknown) => unknown;

/**
 * Una API de mentira: por ruta, lo que responde a cada `GET`; lo demás lleva su método («POST /accounts») y
 * recibe también el cuerpo. Lo que falla se responde con `fail()`.
 */
export function stubApi(handlers: Record<string, Handler>) {
  const requests: string[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(new URL(input instanceof Request ? input.url : input), init);
    const { pathname, search, searchParams } = new URL(request.url);
    const path = pathname.replace("/api/v1", "");
    const method = request.method === "GET" ? "" : `${request.method} `;
    requests.push(method + path + search);
    const handler = handlers[method + path];
    if (!handler) throw new Error(`La prueba no esperaba ${method}${path}`);
    const sent = method ? await request.text() : "";
    const body = await handler(
      Object.fromEntries(searchParams),
      sent ? JSON.parse(sent) : undefined,
    );
    return body instanceof Response ? body : Response.json(body);
  });
  return requests;
}

export const fail = (status = 400, message = "No se pudo.", code = "error") =>
  Response.json({ error: { code, message } }, { status });
