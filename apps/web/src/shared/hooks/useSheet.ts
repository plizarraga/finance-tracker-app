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
  const afterClose = useRef<(() => void) | undefined>(undefined);
  const { sheet, ...rest } = (state as SheetState) ?? {};

  useEffect(() => {
    isClosing.current = false;
    const then = afterClose.current;
    afterClose.current = undefined;
    then?.();
  }, [key]);

  function closeThen(then?: () => void) {
    // Dos avisos de cierre en la misma entrada volverían dos pantallas.
    if (!sheet || isClosing.current) return;
    isClosing.current = true;
    afterClose.current = then;
    void navigate(-1);
  }

  return {
    sheet,
    /** Con `replace`, toma el lugar de la hoja que ya está abierta. */
    open: (name: string, { replace = false } = {}) =>
      void navigate(
        { pathname, search },
        { state: { ...rest, sheet: name }, preventScrollReset: true, replace },
      ),
    close: () => closeThen(),
    /** Hace algo ya cerrada, una sola vez: si también navega, sale de la pantalla y no de la hoja. */
    closeThen,
  };
}

/** Para pasar la hoja de una pantalla a sus partes. */
export type Sheets = ReturnType<typeof useSheet>;
