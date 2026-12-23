import { useNavigate } from "react-router";

/** Vuelve a la pantalla anterior. Quien llegó por un enlace no tiene a dónde volver: va a `fallback`. */
export function useGoBack(fallback: string) {
  const navigate = useNavigate();
  return () => {
    const { idx } = (window.history.state ?? {}) as { idx?: number };
    if (idx) void navigate(-1);
    else void navigate(fallback, { replace: true });
  };
}
