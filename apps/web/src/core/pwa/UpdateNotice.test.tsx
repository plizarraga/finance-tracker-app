import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { tap } from "@/test/actions";
import { UpdateNotice } from "./UpdateNotice.tsx";

type Registration = { update?: () => void; waiting?: Worker | null; active?: Worker | null };
type Options = {
  onRegisteredSW?: (url: string, registration: Registration) => void;
  onNeedReload?: () => void;
};
const sw = vi.hoisted(() => ({
  needRefresh: true,
  setNeedRefresh: vi.fn(),
  updateServiceWorker: vi.fn(),
  options: {} as Options,
}));

vi.mock("virtual:pwa-register/react", () => ({
  useRegisterSW: (options: Options) => {
    sw.options = options;
    return {
      needRefresh: [sw.needRefresh, sw.setNeedRefresh],
      updateServiceWorker: sw.updateServiceWorker,
    };
  },
}));

/** Un service worker de mentira que cambia de estado como los del navegador. */
class Worker extends EventTarget {
  state: ServiceWorkerState;
  constructor(state: ServiceWorkerState) {
    super();
    this.state = state;
  }
  become(state: ServiceWorkerState) {
    this.state = state;
    this.dispatchEvent(new Event("statechange"));
  }
}

const reload = vi.fn();

const open = (registration: Registration) => {
  render(<UpdateNotice />);
  act(() => sw.options.onRegisteredSW?.("/sw.js", registration));
};
/** Una versión nueva que espera a que la acepten, junto a la que está en uso. */
function openWithWaiting() {
  const next = new Worker("installed");
  open({ waiting: next, active: new Worker("activated") });
  return next;
}
/** `vite-plugin-pwa` recarga por su cuenta si no se le pasa `onNeedReload`: que falte es un error. */
function announceReload() {
  if (!sw.options.onNeedReload) throw new Error("Falta `onNeedReload`");
  sw.options.onNeedReload();
}

beforeEach(() => {
  sw.needRefresh = true;
  vi.clearAllMocks();
  vi.stubGlobal("location", { reload });
});

afterEach(() => {
  vi.useRealTimers();
});

test("dice que hay una versión nueva, sin activarla", () => {
  openWithWaiting();

  const notice = screen.getByRole("status");

  expect(notice.textContent).toContain("Hay una versión nueva");
  expect(sw.updateServiceWorker).not.toHaveBeenCalled();
});

test("al aceptar pide activarla, y no recarga mientras no esté activa", async () => {
  const next = openWithWaiting();

  await tap("Actualizar");
  next.become("activating");

  expect(sw.updateServiceWorker).toHaveBeenCalled();
  expect(reload).not.toHaveBeenCalled();
});

test("cuando ya está activa recarga una sola vez, aunque se acepte dos veces", async () => {
  const next = openWithWaiting();
  await tap("Actualizar");
  await tap("Actualizar");

  next.become("activating");
  next.become("activated");
  announceReload();

  expect(reload).toHaveBeenCalledOnce();
});

test("si la versión nueva ya se activó sola, como en la primera visita, no recarga sin preguntar", () => {
  open({ waiting: null, active: new Worker("activated") });

  expect(screen.getByRole("status").textContent).toContain("Hay una versión nueva");
  expect(reload).not.toHaveBeenCalled();
});

test("si la versión nueva ya se activó sola, recarga al aceptar", async () => {
  open({ waiting: null, active: new Worker("activated") });

  await tap("Actualizar");

  expect(reload).toHaveBeenCalledOnce();
});

test("no recarga si la versión nueva se aceptó en otra pestaña", () => {
  const next = openWithWaiting();

  next.become("activating");
  next.become("activated");
  announceReload();

  expect(reload).not.toHaveBeenCalled();
});

test("«Después» quita el aviso sin actualizar", async () => {
  render(<UpdateNotice />);

  await tap("Después");

  expect(sw.setNeedRefresh).toHaveBeenCalledWith(false);
  expect(sw.updateServiceWorker).not.toHaveBeenCalled();
});

test("busca versión nueva cada vez que la app vuelve a la vista", () => {
  sw.needRefresh = false;
  const update = vi.fn(async () => {});
  open({ update });

  document.dispatchEvent(new Event("visibilitychange"));

  expect(update).toHaveBeenCalledOnce();
});

test("busca versión nueva cuando la ventana recupera el foco sin haberse ocultado", () => {
  sw.needRefresh = false;
  const update = vi.fn(async () => {});
  open({ update });

  window.dispatchEvent(new Event("focus"));

  expect(update).toHaveBeenCalledOnce();
});

test("al volver varias veces en un minuto busca una sola vez, y después otra", () => {
  vi.useFakeTimers();
  sw.needRefresh = false;
  const update = vi.fn(async () => {});
  open({ update });

  document.dispatchEvent(new Event("visibilitychange"));
  window.dispatchEvent(new Event("focus"));
  expect(update).toHaveBeenCalledOnce();

  vi.advanceTimersByTime(60_000);
  window.dispatchEvent(new Event("focus"));

  expect(update).toHaveBeenCalledTimes(2);
});

test("si la búsqueda falló, como sin red, la siguiente no espera el minuto", async () => {
  sw.needRefresh = false;
  const update = vi.fn(async () => {
    throw new Error("Sin red");
  });
  open({ update });

  window.dispatchEvent(new Event("focus"));
  await act(async () => {});
  window.dispatchEvent(new Event("focus"));

  expect(update).toHaveBeenCalledTimes(2);
});

test("busca versión nueva cada 15 minutos aunque nadie toque la app", () => {
  vi.useFakeTimers();
  sw.needRefresh = false;
  const update = vi.fn(async () => {});
  open({ update });

  vi.advanceTimersByTime(15 * 60_000);

  expect(update).toHaveBeenCalledOnce();
});
