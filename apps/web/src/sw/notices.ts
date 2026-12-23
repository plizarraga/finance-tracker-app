import type { PushMessage } from "contract";
import { REGISTER_PATH } from "../core/config/paths.ts";
import { SERVER_ROUTES } from "./server-routes.ts";

/** Lo que se le pide a `showNotification`. */
type Notice = { title: string; options: NotificationOptions & { data: { url: unknown } } };

/** Lo que se usa de `WindowClient` y de `Clients`. */
type AppWindow = {
  url: string;
  focus: () => Promise<unknown>;
  navigate: (url: string) => Promise<unknown>;
};
type AppWindows = {
  matchAll: (options: {
    type: "window";
    includeUncontrolled?: boolean;
  }) => Promise<readonly AppWindow[]>;
  openWindow: (url: string) => Promise<unknown>;
};

const GENERIC: PushMessage = {
  title: "Finanzas",
  body: "Abre la app para ver qué hay de nuevo.",
  url: REGISTER_PATH,
  tag: "generic",
};

function parse(text: string | undefined): Partial<Record<keyof PushMessage, unknown>> | null {
  try {
    return JSON.parse(text ?? "null");
  } catch {
    return null;
  }
}

const isText = (value: unknown): value is string =>
  typeof value === "string" && value.trim() !== "";

/** El aviso de ese mensaje. Uno ilegible también da un aviso: iOS quita el permiso si un push no enseña nada. */
export function readNotice(text: string | undefined): Notice {
  const message = parse(text);
  const { title, body, url, tag } =
    message && isText(message.title) && isText(message.body)
      ? { title: message.title, body: message.body, url: message.url, tag: message.tag }
      : GENERIC;
  return {
    title,
    options: {
      body,
      tag: isText(tag) ? tag : GENERIC.tag,
      icon: "/icon-192.png",
      lang: "es",
      data: { url: url ?? GENERIC.url },
    },
  };
}

/** La ruta de la app a la que lleva `url`. El inicio, si es de otro sitio o si la contesta el servidor. */
export function pathOf(url: unknown, origin: string): string {
  if (typeof url !== "string" || !URL.canParse(url, origin)) return REGISTER_PATH;
  const target = new URL(url, origin);
  const isApp =
    target.origin === origin && !SERVER_ROUTES.some((route) => route.test(target.pathname));
  return isApp ? target.pathname + target.search : REGISTER_PATH;
}

/** Enseña esa ruta en una ventana de la app que ya esté abierta o, si no hay, en una nueva. */
export async function openNotice(windows: AppWindows, path: string): Promise<void> {
  const pathnameOf = (url: string) => new URL(url, "https://app.invalid").pathname;
  const all = await windows.matchAll({ type: "window", includeUncontrolled: true });
  const there = all.find(({ url }) => pathnameOf(url) === pathnameOf(path));
  // Navegar recarga la página: en la que ya está ahí se perdería lo que alguien escribe.
  if (there) {
    await there.focus();
    return;
  }
  // `navigate` falla en una que abrió antes que el service worker.
  const [open] = await windows.matchAll({ type: "window" });
  if (!open) {
    await windows.openWindow(path);
    return;
  }
  // Enfocar va primero, porque el permiso del toque dura poco. Si no se puede, al menos queda en su ruta.
  await open.focus().catch(() => {});
  await open.navigate(path);
}
