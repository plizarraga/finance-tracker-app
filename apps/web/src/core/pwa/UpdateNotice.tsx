import { useEffect, useState } from "react";
import { useRegisterSW } from "virtual:pwa-register/react";
import { Button } from "@/components/ui/button";

const CHECK_EVERY_MS = 60 * 60 * 1000;

/** Registra el service worker y avisa cuando hay una versión nueva; se activa al aceptar. */
export function UpdateNotice() {
  const [registration, setRegistration] = useState<ServiceWorkerRegistration>();
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({ onRegisteredSW: (_url, registered) => setRegistration(registered) });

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
      className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--tab-bar)+12px)] z-10 px-3"
    >
      {needRefresh && (
        <div className="pointer-events-auto mx-auto max-w-[456px] rounded-3xl border bg-card p-3">
          <p className="px-3 pt-1 pb-2 font-medium">Hay una versión nueva</p>
          <div className="flex justify-end gap-1">
            <Button variant="text" onClick={() => setNeedRefresh(false)}>
              Después
            </Button>
            <Button onClick={() => void updateServiceWorker(true)}>Actualizar</Button>
          </div>
        </div>
      )}
    </div>
  );
}
