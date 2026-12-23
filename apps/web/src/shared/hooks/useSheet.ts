import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router";

type SheetState = { sheet?: string } | null;

/**
 * Qué hoja está abierta. Vive en el historial: el gesto de volver la cierra en vez de salir de la pantalla.
 * Una opción que lleva a otra pantalla navega con `replace`, para no volver a la hoja.
 */
export function useSheet() {
  const { pathname, search, state, key } = useLocation();
  const navigate = useNavigate();
  const isClosing = useRef(false);
  const { sheet, ...rest } = (state as SheetState) ?? {};

  useEffect(() => {
    isClosing.current = false;
  }, [key]);

  return {
    sheet,
    open: (name: string) =>
      void navigate(
        { pathname, search },
        { state: { ...rest, sheet: name }, preventScrollReset: true },
      ),
    close: () => {
      // Dos avisos de cierre en la misma entrada volverían dos pantallas.
      if (!sheet || isClosing.current) return;
      isClosing.current = true;
      void navigate(-1);
    },
  };
}
