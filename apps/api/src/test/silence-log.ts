import { vi } from "vite-plus/test";

/** Calla `console.error` y lo devuelve, para ver qué se registró. Quien lo usa lo restaura en su `afterEach`. */
export const silenceLog = () => vi.spyOn(console, "error").mockImplementation(() => {});
