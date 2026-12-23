import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vite-plus/test";
import { FakeIntersectionObserver } from "./intersection-observer.ts";
import { answerMedia } from "./viewport.ts";

window.scrollTo = () => {};
// La ventana de jsdom mide 1024 px. Las pruebas corren como en el teléfono, salvo las que piden `onDesktop()`.
window.matchMedia = answerMedia(false);
window.IntersectionObserver = FakeIntersectionObserver as unknown as typeof IntersectionObserver;
// jsdom tampoco abre un <dialog>. Atrapar y devolver el foco lo prueba `e2e/`, en un navegador.
HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
};
HTMLDialogElement.prototype.close = function () {
  this.open = false;
};

afterEach(async () => {
  cleanup();
  // Lo que se quedó pidiendo termina aquí: si no, lo guarda en el teléfono de la prueba que sigue.
  await new Promise((resolve) => setTimeout(resolve, 10));
  localStorage.clear();
  vi.unstubAllGlobals();
});
