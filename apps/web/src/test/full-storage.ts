import { vi } from "vite-plus/test";

/** Desde aquí el teléfono ya no deja guardar nada, como cuando no queda espacio. */
export const fillStorage = () =>
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("No queda espacio.", "QuotaExceededError");
  });
