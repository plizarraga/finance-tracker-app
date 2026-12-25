import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router";

type LoginState = { withPassword?: boolean } | null;

/**
 * Si el inicio de sesión enseña el formulario de la contraseña en vez de la portada. Vive en el historial: Atrás regresa
 * a la portada. La dirección no cambia, así que `next` se conserva.
 */
export function usePasswordView() {
  const { pathname, search, state } = useLocation();
  const navigate = useNavigate();
  const isOpen = !!(state as LoginState)?.withPassword;
  // Lo que se ve o ya va en camino: dos toques seguidos no agregan ni quitan dos entradas, y una respuesta que llega
  // tarde no regresa a la persona si ya volvió sola.
  const isOpenNow = useRef(isOpen);
  useEffect(() => void (isOpenNow.current = isOpen), [isOpen]);

  return {
    isOpen,
    open: () => {
      if (isOpenNow.current) return;
      isOpenNow.current = true;
      void navigate({ pathname, search }, { state: { withPassword: true } satisfies LoginState });
    },
    close: () => {
      if (!isOpenNow.current) return;
      isOpenNow.current = false;
      void navigate(-1);
    },
  };
}
