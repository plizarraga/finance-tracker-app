import { useQuery } from "@tanstack/react-query";
import { useEffect, useSyncExternalStore } from "react";
import { hasIconBadge, showIconBadge } from "@/core/pwa/icon-badge";
import { sessionQuery } from "@/features/auth/api/session.queries";
import { useKnownDueCount } from "@/features/templates/api/useDueCount";
import { deviceKeyQuery, notificationsQuery } from "./api/notifications.queries.ts";
import { deviceSupport, hasPermission, onDeviceSupportChange } from "./device.ts";

/**
 * La burbuja en el ícono de la app: el mismo número que junto a Registrar, solo donde llegan los avisos y con el de
 * plantillas encendido (ADR 0013). No pinta nada. Va fuera de las rutas para borrarla también al salir de la sesión.
 */
export function IconBubble() {
  // Solo lee lo que ya pidió `RequireSession`.
  const { data: user } = useQuery({ ...sessionQuery, enabled: false });
  if (!hasIconBadge() || user === undefined) return null;
  return user ? <DueBadge /> : <Badge count={0} />;
}

function DueBadge() {
  const isWanted = useIsWanted();
  const dueCount = useKnownDueCount();
  return <Badge count={isWanted === false ? 0 : isWanted && dueCount} />;
}

/** Con `undefined`, que es no saber, deja el que esté: puede ser el correcto, de un aviso. */
function Badge({ count }: { count: number | undefined }) {
  useEffect(() => {
    if (count === undefined) return undefined;
    const show = () => void showIconBadge(count);
    show();
    // Un aviso que llegó mientras tanto pudo poner otro, sin contar lo que falta por enviar.
    document.addEventListener("visibilitychange", show);
    return () => document.removeEventListener("visibilitychange", show);
  }, [count]);
  return null;
}

const canNotify = () => deviceSupport() === "ready" && hasPermission();

/** Si este dispositivo recibe el aviso de plantillas; `undefined` mientras no se sabe. */
function useIsWanted(): boolean | undefined {
  const isPermitted = useSyncExternalStore(onDeviceSupportChange, canNotify);
  const { data: settings } = useQuery({ ...notificationsQuery, enabled: isPermitted });
  const { data: deviceKey } = useQuery({ ...deviceKeyQuery, enabled: isPermitted });
  if (!isPermitted) return false;
  if (!settings || deviceKey === undefined) return undefined;
  const { publicKey, deviceActive, preferences } = settings;
  return deviceActive && publicKey !== null && deviceKey === publicKey && preferences.templates;
}
