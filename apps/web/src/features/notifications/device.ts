import type { NotificationSettings, PushDevice } from "contract";
import { api, isUnresolved, send } from "@/core/http/client";

/** Lo que falló en el navegador, con su mensaje para la persona. */
export class DeviceError extends Error {}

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

async function subscribe({ publicKey, deviceActive }: NotificationSettings) {
  if (!publicKey)
    throw new DeviceError(
      "Los avisos no están disponibles por ahora. Vuelve a intentar más tarde.",
    );
  const { pushManager } = await readyRegistration();
  try {
    const current = await pushManager.getSubscription();
    // Si el servidor ya no la tiene, pudo quitarla porque venció: mandarle la misma no serviría.
    if (current && deviceActive && publicKeyOf(current) === publicKey) return current;
    await current?.unsubscribe();
    return await pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: publicKey,
    });
  } catch {
    throw new DeviceError(
      "Este navegador no pudo activar los avisos. Revisa tu internet y vuelve a intentar.",
    );
  }
}

/** Suscribe este navegador y lo guarda en la sesión. Repetirlo renueva la dirección y la zona. */
export async function activateDevice(
  settings: NotificationSettings,
): Promise<NotificationSettings> {
  const subscription = await subscribe(settings);
  const { endpoint, keys } = subscription.toJSON() as Pick<PushDevice, "endpoint" | "keys">;
  const device: PushDevice = {
    endpoint,
    keys: { p256dh: keys.p256dh, auth: keys.auth },
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
  try {
    return await (await send(api.notifications.device.$put({ json: device }))).json();
  } catch (error) {
    // Rechazada: nadie la usará.
    if (!isUnresolved(error)) await unsubscribe();
    throw error;
  }
}

export async function deactivateDevice(): Promise<NotificationSettings> {
  const settings = await (await send(api.notifications.device.$delete())).json();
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
