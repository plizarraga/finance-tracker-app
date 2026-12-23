import { vi } from "vite-plus/test";

/** Llaves públicas inventadas, con la forma de una VAPID: 65 bytes que empiezan con 4. */
export const PUBLIC_KEY = `B${"A".repeat(86)}`;
export const OLD_PUBLIC_KEY = `B${"Q".repeat(86)}`;

const bytesOf = (key: string) =>
  Uint8Array.from(atob(`${key.replaceAll("-", "+").replaceAll("_", "/")}=`), (char) =>
    char.charCodeAt(0),
  ).buffer;

type Options = {
  permission?: NotificationPermission;
  /** Lo que contesta la persona si el navegador le pregunta. */
  answer?: NotificationPermission;
  /** La llave de la suscripción que ya tenía. Sin ella, no tenía ninguna. */
  subscribedWith?: string;
};

/**
 * Un navegador con avisos, que jsdom no trae. Solo suple lo del navegador: la suscripción, el permiso, los avisos a
 * la vista y los candados entre pestañas. `removePushBrowser` lo quita.
 */
export function pushBrowser({
  permission = "default",
  answer = "granted",
  subscribedWith,
}: Options = {}) {
  let count = 0;
  const createSubscription = (key: string) => {
    const endpoint = `https://fcm.googleapis.com/fcm/send/navegador-${++count}`;
    return {
      endpoint,
      options: { applicationServerKey: bytesOf(key) },
      toJSON: () => ({
        endpoint,
        expirationTime: null,
        keys: { p256dh: `B${"c".repeat(86)}`, auth: "d".repeat(22) },
      }),
      unsubscribe: async () => {
        browser.subscription = undefined;
        return true;
      },
    };
  };
  const browser = {
    subscription: undefined as ReturnType<typeof createSubscription> | undefined,
    /** Los avisos que siguen a la vista. */
    shown: [] as string[],
    subscribe: vi.fn(async ({ applicationServerKey }: PushSubscriptionOptionsInit) => {
      if (browser.subscription) throw new DOMException("Ya hay una", "InvalidStateError");
      browser.subscription = createSubscription(applicationServerKey as string);
      return browser.subscription;
    }),
    requestPermission: vi.fn(async () => {
      if (notification.permission === "default") notification.permission = answer;
      return notification.permission;
    }),
    /** La persona cambia el permiso en los ajustes del navegador y vuelve a la app. */
    changePermission: (next: NotificationPermission) => {
      notification.permission = next;
      window.dispatchEvent(new Event("focus"));
    },
  };
  const notification = { permission, requestPermission: browser.requestPermission };
  if (subscribedWith) browser.subscription = createSubscription(subscribedWith);

  const registration = {
    pushManager: {
      getSubscription: async () => browser.subscription ?? null,
      subscribe: browser.subscribe,
    },
    getNotifications: async () =>
      browser.shown.map((title) => ({
        close: () => void (browser.shown = browser.shown.filter((one) => one !== title)),
      })),
  };
  let last: Promise<unknown> = Promise.resolve();
  vi.stubGlobal("Notification", notification);
  vi.stubGlobal("PushManager", class {});
  Object.defineProperties(navigator, {
    serviceWorker: {
      configurable: true,
      value: { ready: Promise.resolve(registration), getRegistration: async () => registration },
    },
    locks: {
      configurable: true,
      value: {
        request: (_name: string, action: () => Promise<unknown>) => {
          last = last.then(action, action);
          return last;
        },
      },
    },
  });
  return browser;
}

/** Un iPhone o iPad, que sin la app instalada no tienen avisos. */
export function appleBrowser(userAgent: string, { standalone = false } = {}) {
  Object.defineProperties(navigator, {
    userAgent: { configurable: true, value: userAgent },
    maxTouchPoints: { configurable: true, value: 5 },
    standalone: { configurable: true, value: standalone },
  });
}

/** Deja el navegador como lo trae jsdom. */
export function removePushBrowser() {
  for (const name of ["serviceWorker", "locks", "userAgent", "maxTouchPoints", "standalone"])
    Reflect.deleteProperty(navigator, name);
}
