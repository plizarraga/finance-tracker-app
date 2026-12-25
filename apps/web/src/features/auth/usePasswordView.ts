import { useEffect, useRef } from "react";
import { useLocation, useNavigate, useNavigation } from "react-router";

type LoginState = { withPassword?: boolean } | null;

/**
 * Si el inicio de sesión enseña el formulario de la contraseña en vez de la portada. Vive en el historial: Atrás regresa
 * a la portada. La dirección no cambia, así que `next` se conserva.
 */
export function usePasswordView() {
  const { pathname, search, state, key } = useLocation();
  const navigate = useNavigate();
  const isIdle = useNavigation().state === "idle";
  const isOpen = !!(state as LoginState)?.withPassword;
  // Lo que se ve, o `null` si ya se va a otra entrada: dos toques o una respuesta que llega tarde no mueven el historial.
  const current = useRef<"cover" | "password" | null>(null);
  const closing = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    current.current = isIdle ? (isOpen ? "password" : "cover") : null;
    return () => {
      current.current = null;
      clearTimeout(closing.current);
    };
  }, [isOpen, isIdle, key]);

  return {
    isOpen,
    open: () => {
      if (current.current !== "cover") return;
      current.current = null;
      void navigate({ pathname, search }, { state: { withPassword: true } satisfies LoginState });
    },
    /** Dice si va a regresar a la portada. Espera un instante: si antes se cambia de entrada, ya no retrocede. */
    close: () => {
      if (current.current !== "password") return false;
      clearTimeout(closing.current);
      closing.current = setTimeout(() => {
        current.current = null;
        void navigate(-1);
      });
      return true;
    },
  };
}
