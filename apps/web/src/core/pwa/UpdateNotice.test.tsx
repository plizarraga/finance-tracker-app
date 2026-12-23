import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vite-plus/test";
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

function open(registration: Registration) {
  render(<UpdateNotice />);
  act(() => sw.options.onRegisteredSW?.("/sw.js", registration));
}

const accept = () => userEvent.click(screen.getByRole("button", { name: "Actualizar" }));

beforeEach(() => {
  sw.needRefresh = true;
  vi.clearAllMocks();
  vi.stubGlobal("location", { reload });
});

test("al aceptar activa la versión que espera y recarga una sola vez, cuando ya está activa", async () => {
  const next = new Worker("installed");
  open({ waiting: next, active: new Worker("activated") });
  expect(screen.getByRole("status").textContent).toContain("Hay una versión nueva");
  expect(sw.updateServiceWorker).not.toHaveBeenCalled();

  await accept();
  await accept();
  expect(sw.updateServiceWorker).toHaveBeenCalled();
  next.become("activating");
  expect(reload).not.toHaveBeenCalled();
  next.become("activated");
  sw.options.onNeedReload?.();
  expect(reload).toHaveBeenCalledOnce();
});

test("si la versión nueva ya se activó sola, como en la primera visita, recarga al aceptar", async () => {
  open({ waiting: null, active: new Worker("activated") });
  expect(reload).not.toHaveBeenCalled();
  await accept();
  expect(reload).toHaveBeenCalledOnce();
});

test("no recarga si la versión nueva se aceptó en otra pestaña", () => {
  const next = new Worker("installed");
  open({ waiting: next, active: new Worker("activated") });
  next.become("activating");
  next.become("activated");
  // `vite-plugin-pwa` recarga por su cuenta si no se le pasa `onNeedReload`.
  expect(sw.options.onNeedReload).toBeDefined();
  sw.options.onNeedReload?.();
  expect(reload).not.toHaveBeenCalled();
});

test("«Después» quita el aviso sin actualizar", async () => {
  render(<UpdateNotice />);
  await userEvent.click(screen.getByRole("button", { name: "Después" }));
  expect(sw.setNeedRefresh).toHaveBeenCalledWith(false);
  expect(sw.updateServiceWorker).not.toHaveBeenCalled();
});

test("busca versión nueva cada vez que la app vuelve a la vista", () => {
  sw.needRefresh = false;
  render(<UpdateNotice />);
  const update = vi.fn(async () => {});
  act(() => sw.options.onRegisteredSW?.("/sw.js", { update }));
  document.dispatchEvent(new Event("visibilitychange"));
  expect(update).toHaveBeenCalledOnce();
});
