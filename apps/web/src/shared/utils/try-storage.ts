/** Sin permiso o sin espacio la app sigue igual, solo que al volver a abrirla no recuerda. */
export function tryStorage(action: () => void) {
  try {
    action();
  } catch {
    // No hay nada que decirle a la persona.
  }
}
