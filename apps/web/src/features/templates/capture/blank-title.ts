/** El título en la computadora de lo que se registra sin plantilla, donde el tipo es una fila. */
export const blankTitle = (isCorrection: boolean): string =>
  isCorrection ? "Corregir movimiento" : "Nuevo movimiento";
