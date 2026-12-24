import type { PushMessage } from "contract";
import { REGISTER_PATH } from "../core/config/paths.ts";
import { showIconBadge } from "../core/pwa/icon-badge.ts";
import { SERVER_ROUTES } from "./server-routes.ts";

/** Lo que se le pide a `showNotification`. */
type Notice = { title: string; options: NotificationOptions & { data: { url: unknown } } };

/**
 * Lo que se usa de `PushEvent`. `notification` es el aviso declarativo que el navegador ya entendió; todavía no está en
 * los tipos de TypeScript.
 */
type ReceivedPush = { notification?: unknown; data: { text: () => string } | null };
/** Lo que se usa de `ServiceWorkerRegistration`. */
type NoticeTray = {
  showNotification: (title: string, options: NotificationOptions) => Promise<void>;
};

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

const GENERIC = {
  title: "Finanzas",
  body: "Abre la app para ver qué hay de nuevo.",
  navigate: REGISTER_PATH,
  tag: "generic",
};

type Unchecked<T> = Partial<Record<keyof T, unknown>>;
type UncheckedMessage = {
  app_badge?: unknown;
  notification?: Unchecked<PushMessage["notification"]> | null;
};

function parse(text: string | undefined): UncheckedMessage | undefined {
  try {
    return JSON.parse(text ?? "null") ?? undefined;
  } catch {
    return undefined;
  }
}

const isText = (value: unknown): value is string =>
  typeof value === "string" && value.trim() !== "";

/** El aviso de ese mensaje. Uno ilegible también da un aviso: iOS quita el permiso si un push no enseña nada. */
export function readNotice(text: string | undefined): Notice {
  const sent = parse(text)?.notification;
  const { title, body, navigate, tag } =
    sent && isText(sent.title) && isText(sent.body)
      ? { title: sent.title, body: sent.body, navigate: sent.navigate, tag: sent.tag }
      : GENERIC;
  return {
    title,
    options: {
      body,
      tag: isText(tag) ? tag : GENERIC.tag,
      icon: "/icon-192.png",
      lang: "es",
      data: { url: navigate ?? GENERIC.navigate },
    },
  };
}

const isCount = (value: unknown): value is number =>
  Number.isSafeInteger(value) && Number(value) >= 0;

/** El número para el ícono, de cualquiera de los dos lugares donde viaja. Uno ilegible es como si no viniera. */
function readBadge(text: string | undefined): number | undefined {
  const message = parse(text);
  return [message?.app_badge, message?.notification?.app_badge].find(isCount);
}

/**
 * Enseña el aviso de ese push, salvo que el navegador ya lo haya entendido: el del service worker sustituiría al suyo, y
 * tocarlo volvería a depender de `openNotice`, que en iOS enfoca la app sin llevarla a la dirección (ADR 0013). El
 * número del ícono lo pone quien enseña el aviso.
 */
export async function showPush({ notification, data }: ReceivedPush, tray: NoticeTray) {
  if (notification) return;
  const text = data?.text();
  const { title, options } = readNotice(text);
  await tray.showNotification(title, options);
  const badge = readBadge(text);
  if (badge !== undefined) await showIconBadge(badge);
}

/** La dirección completa de la app a la que lleva `url`. El inicio, si es de otro sitio o si la contesta el servidor. */
export function addressOf(url: unknown, origin: string): string {
  const address = new URL(REGISTER_PATH, origin);
  if (typeof url !== "string" || !URL.canParse(url, origin)) return address.href;
  const target = new URL(url, origin);
  const isApp =
    target.origin === origin && !SERVER_ROUTES.some((route) => route.test(target.pathname));
  if (isApp) {
    // Sobre el origen de la app, y no como ruta suelta: una que empieza con `//` llevaría a otro sitio.
    address.pathname = target.pathname;
    address.search = target.search;
  }
  return address.href;
}

/** Enseña esa dirección en una ventana de la app que ya esté abierta o, si no hay, en una nueva. */
export async function openNotice(windows: AppWindows, address: string): Promise<void> {
  const pathnameOf = (url: string) => new URL(url).pathname;
  const all = await windows.matchAll({ type: "window", includeUncontrolled: true });
  const there = all.find(({ url }) => pathnameOf(url) === pathnameOf(address));
  // Navegar recarga la página: en la que ya está ahí se perdería lo que alguien escribe.
  if (there) {
    await there.focus();
    return;
  }
  // `navigate` falla en una que abrió antes que el service worker.
  const [open] = await windows.matchAll({ type: "window" });
  if (!open) {
    await windows.openWindow(address);
    return;
  }
  // Enfocar va primero, porque el permiso del toque dura poco. Si no se puede, al menos queda en su ruta.
  await open.focus().catch(() => {});
  await open.navigate(address);
}
