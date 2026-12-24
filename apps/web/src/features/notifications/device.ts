import type { NotificationSettings, PushDevice } from "contract";
import { isUnresolved } from "@/core/http/client";
import { removeDevice, saveDevice } from "./api/device-writes.ts";

/** Lo que falló en el navegador, con su mensaje para la persona. */
export class DeviceError extends Error {}

/** La sesión es de otra persona o ya terminó. Al confirmarla, cualquier otro error es que no se pudo saber. */
export class SessionChangedError extends DeviceError {
  constructor() {
    super("La sesión cambió. Vuelve a intentar.");
  }
}

/** Si este navegador puede recibir avisos y, si no, por qué. */
export type DeviceSupport = "ready" | "blocked" | "needs-install" | "unsupported";

/** Un iPad se presenta como Mac; la diferencia es que se toca. */
export const isAppleMobile = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

export function deviceSupport(): DeviceSupport {
  if ("serviceWorker" in navigator && "PushManager" in window && "Notification" in window)
    return Notification.permission === "denied" ? "blocked" : "ready";
  // En iOS y iPadOS solo hay avisos en la app agregada a la pantalla de inicio.
  const isInstalled = (navigator as { standalone?: boolean }).standalone === true;
  return isAppleMobile() && !isInstalled ? "needs-install" : "unsupported";
}

/** El permiso está dado. Puede volver a «preguntar» sin que nadie lo apague: el navegador lo quita por falta de uso. */
export const hasPermission = () =>
  "Notification" in window && Notification.permission === "granted";

/** El permiso no avisa cuando cambia en los ajustes: se vuelve a mirar al regresar a la app. */
export function onDeviceSupportChange(callback: () => void): () => void {
  window.addEventListener("focus", callback);
  document.addEventListener("visibilitychange", callback);
  return () => {
    window.removeEventListener("focus", callback);
    document.removeEventListener("visibilitychange", callback);
  };
}

/** Pregunta si hace falta. Se llama directo desde el toque: después de esperar algo, Safari ya no pregunta. */
export async function askPermission(): Promise<void> {
  const permission = await Notification.requestPermission();
  if (permission === "denied") throw new DeviceError("El navegador no dio permiso.");
  if (permission === "default")
    throw new DeviceError("Falta tu permiso. Vuelve a intentar y elige «Permitir».");
}

/**
 * Un cambio a la vez en este navegador, también entre pestañas y en el orden en que se pidieron: así lo que limpia
 * una sesión que termina no se cruza con lo que activa la siguiente.
 */
export const inTurn = <T>(action: () => Promise<T>): Promise<T> =>
  navigator.locks.request("push-device", action) as Promise<T>;

const READY_TIMEOUT_MS = 10_000;

/** El service worker activo. Al abrir la app por primera vez tarda en instalarse, y puede no lograrlo. */
async function readyRegistration(): Promise<ServiceWorkerRegistration> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new DeviceError("La app todavía se está preparando. Vuelve a intentar.")),
      READY_TIMEOUT_MS,
    );
  });
  try {
    return await Promise.race([navigator.serviceWorker.ready, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** La llave con que se creó, como la da el servidor: en base64url y sin relleno. */
function publicKeyOf({ options }: PushSubscription): string {
  const bytes = new Uint8Array(options.applicationServerKey ?? new ArrayBuffer());
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

/** La llave de la suscripción que tiene este navegador, o `null` si no tiene. */
export async function subscribedKey(): Promise<string | null> {
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    return subscription ? publicKeyOf(subscription) : null;
  } catch {
    return null;
  }
}

type Activation = {
  publicKey: string;
  /** Si el servidor tiene activo este dispositivo. */
  deviceActive: boolean;
  /** Falla si la sesión ya no es de quien los enciende. */
  confirmSession: () => Promise<void>;
  /** Si no se pudo saber de quién es la sesión, se queda el que el servidor tiene con seguridad. */
  keepIfUnconfirmed?: boolean;
};

const inBrowser = async <T>(action: () => Promise<T>): Promise<T> => {
  try {
    return await action();
  } catch {
    throw new DeviceError(
      "Este navegador no pudo activar los avisos. Revisa tu internet y vuelve a intentar.",
    );
  }
};

async function subscribe({ publicKey, deviceActive, confirmSession }: Activation) {
  const { pushManager } = await readyRegistration();
  const current = await inBrowser(() => pushManager.getSubscription());
  // Si el servidor ya no la tiene, pudo quitarla porque venció: mandarle la misma no serviría.
  if (current && deviceActive && publicKeyOf(current) === publicKey) {
    await confirmSession();
    return { subscription: current, isNew: false };
  }
  if (current) {
    // Podría ser de quien entró después en otra pestaña.
    await confirmSession();
    await inBrowser(() => current.unsubscribe());
  }
  const created = await inBrowser(() =>
    pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey }),
  );
  try {
    await confirmSession();
  } catch (error) {
    await unsubscribe();
    throw error;
  }
  return { subscription: created, isNew: true };
}

/**
 * Suscribe este navegador y lo guarda en la sesión. Repetirlo renueva la dirección y la zona. La sesión se confirma
 * justo antes de guardarlo y otra vez después: si cambió en medio, quedaría activo para otra persona y se quita.
 */
export async function activateDevice(activation: Activation): Promise<NotificationSettings> {
  const { subscription, isNew } = await subscribe(activation);
  const { endpoint, keys } = subscription.toJSON() as Pick<PushDevice, "endpoint" | "keys">;
  const saving = saveDevice({
    endpoint,
    keys: { p256dh: keys.p256dh, auth: keys.auth },
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });
  // Una nueva sin respuesta pudo no guardarse: el servidor seguiría con la dirección anterior, que ya no sirve.
  let isStored = !isNew;
  try {
    await saving;
    isStored = true;
  } catch (error) {
    if (!isUnresolved(error)) {
      // Rechazada: nadie la usará.
      await unsubscribe();
      throw error;
    }
    // Sin respuesta pudo guardarse, así que también se confirma de quién es la sesión.
  }
  try {
    await activation.confirmSession();
  } catch (error) {
    const isUnconfirmed = !(error instanceof SessionChangedError);
    if (activation.keepIfUnconfirmed && isUnconfirmed && isStored) return saving;
    await deactivateDevice().catch(unsubscribe);
    throw error;
  }
  return saving;
}

export async function deactivateDevice(): Promise<NotificationSettings> {
  const settings = await removeDevice();
  await unsubscribe();
  return settings;
}

/** Sin suscripción, el navegador descarta también lo que venga en camino. */
export async function unsubscribe(): Promise<void> {
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    await (await registration?.pushManager.getSubscription())?.unsubscribe();
  } catch {
    // El servidor ya no le manda nada a esa dirección.
  }
}

/** Quita los avisos que siguen a la vista. */
export async function closeNotices(): Promise<void> {
  const registration = await navigator.serviceWorker.getRegistration();
  for (const notice of (await registration?.getNotifications()) ?? []) notice.close();
}
