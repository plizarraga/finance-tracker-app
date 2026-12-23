import { readFileSync } from "node:fs";
import { beforeEach, expect, test, vi } from "vite-plus/test";

// `public/recovery.js` corre antes que el bundle y sin compilar: se prueba tal cual se sirve.
const source = readFileSync("public/recovery.js", "utf8");

const reload = vi.fn();
const unregister = vi.fn(async () => true);
let session: Map<string, string>;

function openTab(onLine = true) {
  const root = document.createElement("div");
  const tab = {
    addEventListener: root.addEventListener.bind(root),
    location: { origin: "https://app.test", reload },
    navigator: { onLine, serviceWorker: { getRegistrations: async () => [{ unregister }] } },
    sessionStorage: {
      getItem: (k: string) => session.get(k) ?? null,
      setItem: (k: string, v: string) => session.set(k, v),
    },
  } as { reloadFresh?: () => void } & Record<string, unknown>;
  // oxlint-disable-next-line no-new-func, typescript/no-implied-eval
  new Function("window", source)(tab);
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
  return {
    failScript: (src: string) => {
      const script = root.appendChild(document.createElement("script"));
      script.setAttribute("src", src);
      script.dispatchEvent(new Event("error"));
      return settle();
    },
    failChunk: () => {
      root.dispatchEvent(new Event("vite:preloadError"));
      return settle();
    },
    reloadFresh: () => {
      tab.reloadFresh?.();
      return settle();
    },
  };
}

beforeEach(() => {
  session = new Map();
  vi.clearAllMocks();
});

test("si el JavaScript de una versión vieja ya no existe, quita el service worker y recarga", async () => {
  await openTab().failScript("https://app.test/assets/index-viejo.js");
  expect(unregister).toHaveBeenCalledOnce();
  expect(reload).toHaveBeenCalledOnce();
});

test("si tras recargar vuelve a fallar, no entra en un ciclo", async () => {
  await openTab().failChunk();
  await openTab().failChunk();
  expect(reload).toHaveBeenCalledOnce();
});

test("«Recargar» funciona aunque ya se haya intentado", async () => {
  const tab = openTab();
  await tab.failChunk();
  await tab.reloadFresh();
  expect(reload).toHaveBeenCalledTimes(2);
});

test("sin conexión no toca el service worker, que es lo que deja abrir la app", async () => {
  const tab = openTab(false);
  await tab.failChunk();
  await tab.reloadFresh();
  expect(unregister).not.toHaveBeenCalled();
});

test("un script de otro sitio que falla no recarga la app", async () => {
  await openTab().failScript("https://otro.test/assets/x.js");
  expect(reload).not.toHaveBeenCalled();
});
