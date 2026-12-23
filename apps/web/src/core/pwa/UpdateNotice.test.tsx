import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vite-plus/test";
import { UpdateNotice } from "./UpdateNotice.tsx";

type Options = { onRegisteredSW?: (url: string, registration: { update: () => void }) => void };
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

beforeEach(() => {
  sw.needRefresh = true;
  vi.clearAllMocks();
});

test("avisa de la versión nueva y solo la activa cuando la persona acepta", async () => {
  render(<UpdateNotice />);
  expect(screen.getByRole("status").textContent).toContain("Hay una versión nueva");
  expect(sw.updateServiceWorker).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole("button", { name: "Actualizar" }));
  expect(sw.updateServiceWorker).toHaveBeenCalledWith(true);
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
