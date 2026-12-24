import { vi } from "vite-plus/test";

/**
 * El ícono de la app, que jsdom no trae. `shown` es el número que se ve, y `undefined` si no hay ninguno;
 * `removeIconBadge` lo quita.
 */
export function iconBadge({ shown }: { shown?: number } = {}) {
  const icon = {
    shown,
    set: vi.fn(async (count: number) => void (icon.shown = count)),
    clear: vi.fn(async () => void (icon.shown = undefined)),
  };
  Object.defineProperties(navigator, {
    setAppBadge: { configurable: true, value: icon.set },
    clearAppBadge: { configurable: true, value: icon.clear },
  });
  return icon;
}

export function removeIconBadge() {
  for (const name of ["setAppBadge", "clearAppBadge"]) Reflect.deleteProperty(navigator, name);
}
