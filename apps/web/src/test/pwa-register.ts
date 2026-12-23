import type { useRegisterSW as registerSW } from "virtual:pwa-register/react";

/**
 * El doble de `virtual:pwa-register/react`: nunca hay versión nueva. Ese módulo solo existe en el build, así
 * que toda prueba que abre la app lo declara en su archivo:
 * `vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));`
 */
export const useRegisterSW: typeof registerSW = () => ({
  needRefresh: [false, () => {}],
  offlineReady: [false, () => {}],
  updateServiceWorker: async () => {},
});
