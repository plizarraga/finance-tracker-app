import { readFileSync } from "node:fs";
import { beforeEach, expect, test, vi } from "vite-plus/test";

// `public/recovery.js` corre antes que el bundle y sin compilar: se prueba tal cual se sirve.
const source = readFileSync("public/recovery.js", "utf8");

const reload = vi.fn();
const unregister = vi.fn(async () => true);
/** Lo primero que hace al quitar el service worker, y lo hace enseguida: si no se llamó, no va a recargar. */
const getRegistrations = vi.fn(async () => [{ unregister }]);
let session: Map<string, string>;

function openTab(onLine = true) {
  const root = document.createElement("div");
  const tab = {
    addEventListener: root.addEventListener.bind(root),
    location: { origin: "https://app.test", reload },
    navigator: { onLine, serviceWorker: { getRegistrations } },
    sessionStorage: {
      getItem: (k: string) => session.get(k) ?? null,
      setItem: (k: string, v: string) => session.set(k, v),
    },
  } as { reloadFresh?: () => void } & Record<string, unknown>;
  // oxlint-disable-next-line no-new-func, typescript/no-implied-eval
  new Function("window", source)(tab);
  return {
    failScript: (src: string) => {
      const script = root.appendChild(document.createElement("script"));
      script.setAttribute("src", src);
      script.dispatchEvent(new Event("error"));
    },
    failChunk: () => void root.dispatchEvent(new Event("vite:preloadError")),
    reloadFresh: () => tab.reloadFresh?.(),
  };
}

/** Espera a que la página se haya recargado. */
const reloaded = () => vi.waitUntil(() => reload.mock.calls.length > 0);

beforeEach(() => {
  session = new Map();
  vi.clearAllMocks();
});

test("si el JavaScript de una versión vieja ya no existe, quita el service worker y recarga", async () => {
  openTab().failScript("https://app.test/assets/index-viejo.js");
  await reloaded();

  expect(unregister).toHaveBeenCalledOnce();
  expect(reload).toHaveBeenCalledOnce();
});

test("si tras recargar vuelve a fallar, no entra en un ciclo", async () => {
  openTab().failChunk();
  await reloaded();

  openTab().failChunk();

  expect(getRegistrations).toHaveBeenCalledOnce();
  expect(reload).toHaveBeenCalledOnce();
});

test("«Recargar» funciona aunque ya se haya intentado", async () => {
  const tab = openTab();
  tab.failChunk();
  await reloaded();
  reload.mockClear();

  tab.reloadFresh();
  await reloaded();

  expect(reload).toHaveBeenCalledOnce();
});

test("sin conexión no toca el service worker, que es lo que deja abrir la app", () => {
  const tab = openTab(false);

  tab.failChunk();
  tab.reloadFresh();

  expect(getRegistrations).not.toHaveBeenCalled();
});

test("un script de otro sitio que falla no recarga la app", () => {
  openTab().failScript("https://otro.test/assets/x.js");

  expect(getRegistrations).not.toHaveBeenCalled();
  expect(reload).not.toHaveBeenCalled();
});
