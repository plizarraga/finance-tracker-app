import type { BrowserContext, Page, Worker } from "@playwright/test";
import type { PushMessage } from "contract";

/**
 * Sustituye la suscripción del navegador por una inventada: la real la da el servicio push de Google. Queda guardada
 * en la página, así que se puede recargar.
 */
export const stubPushSubscription = (context: BrowserContext) =>
  context.addInitScript(() => {
    const KEY = "e2e-push-key";
    const build = (key: string) => ({
      endpoint: "https://fcm.googleapis.com/fcm/send/dispositivo-inventado",
      options: {
        applicationServerKey: Uint8Array.from(
          atob(key.replaceAll("-", "+").replaceAll("_", "/")),
          (char) => char.charCodeAt(0),
        ).buffer,
      },
      toJSON() {
        const keys = { p256dh: `B${"c".repeat(86)}`, auth: "d".repeat(22) };
        return { endpoint: this.endpoint, expirationTime: null, keys };
      },
      unsubscribe: async () => {
        localStorage.removeItem(KEY);
        return true;
      },
    });
    Object.assign(PushManager.prototype, {
      getSubscription: async () => {
        const key = localStorage.getItem(KEY);
        return key ? build(key) : null;
      },
      subscribe: async ({ applicationServerKey }: { applicationServerKey: string }) => {
        localStorage.setItem(KEY, applicationServerKey);
        return build(applicationServerKey);
      },
    });
  });

/**
 * El permiso de los avisos. El Chromium sin ventana de CI lo da siempre por bloqueado, aunque Playwright lo conceda;
 * con `default`, la persona contesta que sí cuando la página pregunta. La respuesta dura al recargar.
 */
export const stubPermission = (context: BrowserContext, initial: NotificationPermission) =>
  context.addInitScript((initialPermission) => {
    const KEY = "e2e-permission";
    Object.defineProperty(Notification, "permission", {
      get: () => localStorage.getItem(KEY) ?? initialPermission,
    });
    Notification.requestPermission = async () => {
      localStorage.setItem(KEY, "granted");
      return "granted";
    };
  }, initial);

/** Abre la app y espera a que su service worker la controle, como desde la segunda vez que se abre. */
export async function openControlled(page: Page, path: string): Promise<Worker> {
  await page.goto(path);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const [worker] = page.context().serviceWorkers();
  if (!worker) throw new Error("No hay service worker");
  return worker;
}

/** Entrega un mensaje al service worker, como si llegara del servicio push. */
export async function deliverPush(page: Page, data: string) {
  const cdp = await page.context().newCDPSession(page);
  const registration = new Promise<string>((resolve) => {
    cdp.on("ServiceWorker.workerRegistrationUpdated", ({ registrations }) => {
      const [first] = registrations;
      if (first) resolve(first.registrationId);
    });
  });
  await cdp.send("ServiceWorker.enable");
  await cdp.send("ServiceWorker.deliverPushMessage", {
    origin: new URL(page.url()).origin,
    registrationId: await registration,
    data,
  });
  await cdp.detach();
}

type Notice = { title: string; body: string };

/** Entrega un aviso con la forma que manda la API, que abre esa ruta. `bubble` es el número para el ícono. */
export function deliverNotice(
  page: Page,
  { title, body }: Notice,
  path: string,
  { bubble }: { bubble?: number } = {},
) {
  const navigate = new URL(path, page.url()).href;
  const message: PushMessage = {
    web_push: 8030,
    app_badge: bubble,
    notification: { title, body, navigate, tag: "test", lang: "es", app_badge: bubble },
  };
  return deliverPush(page, JSON.stringify(message));
}

/** Anota el número del ícono, que no se ve desde la página ni desde el service worker; cero es borrarlo. */
const recordIcon = () => {
  const scope = globalThis as unknown as { iconBadge?: number };
  Object.assign(Object.getPrototypeOf(navigator), {
    setAppBadge: async (count: number) => void (scope.iconBadge = count),
    clearAppBadge: async () => void (scope.iconBadge = 0),
  });
};
export const stubIcon = (context: BrowserContext) => context.addInitScript(recordIcon);
export const stubWorkerIcon = (worker: Worker) => worker.evaluate(recordIcon);

/** El último número que se le puso al ícono desde ahí; `undefined` si no se ha tocado. */
export const iconBadge = (from: { evaluate: <T>(read: () => T) => Promise<T> }) =>
  from.evaluate(() => (globalThis as unknown as { iconBadge?: number }).iconBadge);

type NoticeScope = {
  notices: (Notice & { data: unknown; close: () => void })[];
  registration: object;
  dispatchEvent: (event: Event) => boolean;
};

/** Guarda en memoria los avisos que muestra el service worker: sin permiso, el sistema no los acepta. */
export const stubNoticeTray = (worker: Worker) =>
  worker.evaluate(() => {
    const scope = globalThis as unknown as NoticeScope;
    scope.notices = [];
    Object.assign(scope.registration, {
      showNotification: async (title: string, { body, data }: { body: string; data: unknown }) => {
        const close = () => {
          scope.notices = scope.notices.filter((notice) => notice.close !== close);
        };
        scope.notices.push({ title, body, data, close });
      },
    });
  });

/** Los avisos a la vista. */
export const shownNotices = (worker: Worker): Promise<Notice[]> =>
  worker.evaluate(() =>
    (globalThis as unknown as NoticeScope).notices.map(({ title, body }) => ({ title, body })),
  );

/**
 * Toca el aviso y espera a que el service worker termine, también de navegar. El navegador no deja hacerlo desde
 * fuera: se le entrega el toque al service worker.
 */
export const tapNotice = (worker: Worker) =>
  worker.evaluate(async () => {
    const scope = globalThis as unknown as NoticeScope;
    const [notification] = scope.notices;
    if (!notification) throw new Error("No hay avisos a la vista");
    const pending: Promise<unknown>[] = [];
    const waitUntil = (work: Promise<unknown>) => void pending.push(work);
    scope.dispatchEvent(Object.assign(new Event("notificationclick"), { notification, waitUntil }));
    // Un toque simulado no da permiso de enfocar la ventana, así que esa parte sí puede fallar.
    await Promise.allSettled(pending);
  });
