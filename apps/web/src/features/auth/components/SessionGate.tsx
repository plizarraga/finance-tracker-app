import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { Navigate, Outlet, useLocation, useSearchParams } from "react-router";
import { Button } from "@/components/ui/button";
import { ApiError, errorMessage } from "@/core/http/client";
import { SETTINGS_PATH } from "@/features/settings/settings-path";
import { Notice } from "@/shared/components/Notice";
import { restoredQuery, sessionQuery } from "../api/session.queries.ts";
import { safeReturnPath } from "../safe-return-path.ts";
import { usePasswordView } from "../usePasswordView.ts";

/**
 * Deja pasar solo con sesión. Si no se pudo saber (sin conexión o falló el servidor), no saca a la persona. Con datos guardados
 * en el teléfono pasa sin esperar la respuesta.
 */
export function RequireSession() {
  const { data, error, isPending, isFetching, refetch } = useQuery(sessionQuery);
  const { data: isRestored = false } = useQuery(restoredQuery);
  const { pathname, search } = useLocation();

  if (data || (data === undefined && isRestored)) return <Outlet />;
  if (isPending) return null;
  if (data === null) {
    // De Preferencias se sale al cerrar sesión: la siguiente vez se empieza por el inicio.
    const next = pathname === SETTINGS_PATH ? "" : `?next=${encodeURIComponent(pathname + search)}`;
    return <Navigate to={`/login${next}`} replace />;
  }
  return (
    <Notice
      title={error instanceof ApiError ? "No se pudo abrir la app" : "Sin conexión"}
      message={errorMessage(error)}
    >
      <Button variant="primary" disabled={isFetching} onClick={() => void refetch()}>
        Reintentar
      </Button>
    </Notice>
  );
}

/** Para el inicio de sesión: con sesión abierta, sigue a la pantalla que se quería ver. */
export function PublicOnly() {
  const { data } = useQuery(sessionQuery);
  const [params] = useSearchParams();
  const { isOpen: isPassword, close: closePassword } = usePasswordView();
  const isLeavingPassword = !!data && isPassword;
  useEffect(() => {
    if (isLeavingPassword) closePassword();
  });

  if (!data) return <Outlet />;
  // Primero se regresa a la portada: si se quedara en el historial, el primer Atrás no haría nada.
  return isLeavingPassword ? null : <Navigate to={safeReturnPath(params.get("next"))} replace />;
}
