/*
 * El número en el ícono de la app instalada. Lo usan la app y el service worker. Chrome para Android y Firefox no lo
 * tienen, y donde existe puede rechazarse: nunca lanza, para no romper un aviso ni la app.
 */

export const hasIconBadge = () => "setAppBadge" in navigator && "clearAppBadge" in navigator;

/** Pone ese número; con cero lo quita. */
export async function showIconBadge(count: number): Promise<void> {
  if (!hasIconBadge()) return;
  try {
    await (count === 0 ? navigator.clearAppBadge() : navigator.setAppBadge(count));
  } catch {
    // Sin permiso o sin instalar. El número sigue dentro de la app.
  }
}
