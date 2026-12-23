import { vi } from "vite-plus/test";

/** Lo que `matchMedia` contesta a cualquier condición de ancho. */
export const answerMedia = (matches: boolean) => () =>
  ({
    matches,
    addEventListener: () => {},
    removeEventListener: () => {},
  }) as unknown as MediaQueryList;

/** La ventana es la de una computadora. */
export const onDesktop = () => vi.stubGlobal("matchMedia", answerMedia(true));
