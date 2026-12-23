import { vi } from "vite-plus/test";

/** Desde aquí el teléfono está lleno: solo deja reescribir algo con lo mismo de largo o menos. */
export function fillStorage() {
  const write = localStorage.setItem.bind(localStorage);
  return vi.spyOn(Storage.prototype, "setItem").mockImplementation((key, value) => {
    const room = localStorage.getItem(key)?.length ?? 0;
    if (value.length > room) throw new DOMException("No queda espacio.", "QuotaExceededError");
    write(key, value);
  });
}
