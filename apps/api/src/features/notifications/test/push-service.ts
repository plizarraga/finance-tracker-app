import { vi } from "vite-plus/test";
import type { Phone } from "./phone.ts";

type Delivery = { url: string; headers: Record<string, string>; body: Uint8Array };

/**
 * Sustituye `fetch` por un servicio push de mentira: guarda lo que se le manda y contesta 201, o lo que diga
 * `answer` para ese dispositivo. Nada sale a la red. Una redirección se sigue salvo que se pida lo contrario, como hace
 * `fetch`.
 */
export function stubPushService() {
  const deliveries: Delivery[] = [];
  const answers = new Map<string, () => Response | Promise<Response>>();
  const respond = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const request = new Request(input as string, init);
    deliveries.push({
      url: request.url,
      headers: Object.fromEntries(request.headers),
      body: new Uint8Array(await request.arrayBuffer()),
    });
    const response = (await answers.get(request.url)?.()) ?? new Response(null, { status: 201 });
    const location = response.headers.get("location");
    return location && request.redirect === "follow" ? respond(location) : response;
  };
  vi.stubGlobal("fetch", respond);

  const sentTo = ({ device }: Phone) => deliveries.filter(({ url }) => url === device.endpoint);
  const messages = (phone: Phone) => Promise.all(sentTo(phone).map(({ body }) => phone.read(body)));
  return {
    /** Todas las direcciones a las que se mandó algo, en orden. */
    urls: () => deliveries.map(({ url }) => url),
    /** Las cabeceras de lo que se le mandó a ese dispositivo. */
    headersTo: (phone: Phone) => sentTo(phone).map(({ headers }) => headers),
    /** Los mensajes completos, como los recibe el navegador de ese dispositivo. */
    messages,
    /** Los avisos que traen esos mensajes. */
    inbox: async (phone: Phone) => (await messages(phone)).map(({ notification }) => notification),
    /** Desde ahora, lo de ese dispositivo se contesta así. */
    answer: ({ device }: Phone, respondWith: () => Response | Promise<Response>) =>
      answers.set(device.endpoint, respondWith),
  };
}

export type PushService = ReturnType<typeof stubPushService>;
