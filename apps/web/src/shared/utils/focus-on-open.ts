/**
 * Para `ref`: al abrir su hoja, el foco va a este botón. `showModal` enfoca lo que lleva `autofocus`, y React no lo
 * escribe con `autoFocus`.
 */
export const focusOnOpen = (button: HTMLButtonElement | null) =>
  button?.setAttribute("autofocus", "");
