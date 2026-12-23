import { useEffect, useState } from "react";
import { useRegisterSW } from "virtual:pwa-register/react";
import { Button } from "@/components/ui/button";

const CHECK_EVERY_MS = 60 * 60 * 1000;

// Fuera del componente: es siempre el mismo oyente, así que aceptar dos veces recarga una.
function reloadWhenActive(event: Event) {
  if ((event.target as ServiceWorker).state === "activated") window.location.reload();
}

/** Registra el service worker y avisa cuando hay una versión nueva; se activa al aceptar. */
export function UpdateNotice() {
  const [registration, setRegistration] = useState<ServiceWorkerRegistration>();
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW: (_url, registered) => setRegistration(registered),
    // La recarga la hace `accept`. La de `vite-plugin-pwa` no llega si la página abrió sin service
    // worker, y sí llega, sin haber aceptado aquí, cuando se acepta en otra pestaña.
    onNeedReload: () => {},
  });

  function accept() {
    // Sin ninguna página controlada, el navegador activa la versión nueva sin dejarla esperando.
    const next = registration?.waiting ?? registration?.active;
    if (next?.state === "activated") return window.location.reload();
    next?.addEventListener("statechange", reloadWhenActive);
    void updateServiceWorker();
  }

  // La app instalada puede pasar días abierta sin recargar: hay que ir a preguntar.
  useEffect(() => {
    if (!registration) return;
    const check = () => {
      if (document.visibilityState === "visible") registration.update().catch(() => {});
    };
    document.addEventListener("visibilitychange", check);
    const timer = setInterval(check, CHECK_EVERY_MS);
    return () => {
      document.removeEventListener("visibilitychange", check);
      clearInterval(timer);
    };
  }, [registration]);

  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--tab-bar)+var(--bottom-bar)+12px)] z-10 px-3 [:root:has([data-task])_&]:hidden"
    >
      {needRefresh && (
        <div className="pointer-events-auto mx-auto max-w-[456px] rounded-card border bg-card p-3">
          <p className="px-3 pt-1 pb-2 font-medium">Hay una versión nueva</p>
          <div className="flex justify-end gap-1">
            <Button variant="text" onClick={() => setNeedRefresh(false)}>
              Después
            </Button>
            <Button className="bg-primary-soft font-semibold text-primary" onClick={accept}>
              Actualizar
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
