import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vite-plus/test";
import { FakeIntersectionObserver } from "./intersection-observer.ts";

window.scrollTo = () => {};
window.IntersectionObserver = FakeIntersectionObserver as unknown as typeof IntersectionObserver;
// jsdom tampoco abre un <dialog>. Atrapar y devolver el foco lo prueba `e2e/`, en un navegador.
HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
};
HTMLDialogElement.prototype.close = function () {
  this.open = false;
};

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});
