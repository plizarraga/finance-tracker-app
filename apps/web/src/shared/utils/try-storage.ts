/** Sin permiso o sin espacio la app sigue igual, solo que al volver a abrirla no recuerda. Devuelve si se pudo. */
export function tryStorage(action: () => void): boolean {
  try {
    action();
    return true;
  } catch {
    // No hay nada que decirle a la persona.
    return false;
  }
}
