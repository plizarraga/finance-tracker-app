import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";
import { addressOf, openNotice, readNotice } from "./notices.ts";
import { SERVER_ROUTES } from "./server-routes.ts";

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Parameters<typeof precacheAndRoute>[0];
};

// Solo la interfaz. No hay ninguna otra regla, así que ninguna respuesta de la API llega al disco.
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
registerRoute(
  new NavigationRoute(createHandlerBoundToURL("index.html"), { denylist: SERVER_ROUTES }),
);

// La versión nueva espera hasta que la persona acepta el aviso, que manda este mensaje.
self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") void self.skipWaiting();
});

self.addEventListener("push", (event) => {
  const { title, options } = readNotice(event.data?.text());
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const address = addressOf(event.notification.data?.url, self.location.origin);
  event.waitUntil(openNotice(self.clients, address));
});
