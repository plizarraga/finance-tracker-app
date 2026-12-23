import { createEvent, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vite-plus/test";
import { Sheet } from "./sheet.tsx";

const touch = (clientX: number, clientY: number) => ({ touches: [{ clientX, clientY }] });

function openSheet() {
  const onClose = vi.fn();
  render(
    <Sheet title="Nómina" subtitle="Banco" onClose={onClose}>
      <button type="button">Editar cuenta</button>
      <input aria-label="Nombre" />
    </Sheet>,
  );
  return onClose;
}

function swipe(target: Element, right: number, down: number) {
  fireEvent.touchStart(target, touch(100, 100));
  fireEvent.touchMove(target, touch(100 + right / 2, 100 + down / 2));
  fireEvent.touchMove(target, touch(100 + right, 100 + down));
  fireEvent.touchEnd(target);
}

/** Lanza el evento como si ocurriera a esos milisegundos. */
function fireAt(ms: number, target: Element, event: Event) {
  Object.defineProperty(event, "timeStamp", { value: ms });
  fireEvent(target, event);
}

test("la hoja dice de qué es, y su subtítulo la describe", () => {
  openSheet();
  expect(screen.getByRole("dialog", { name: "Nómina", description: "Banco" })).toBeTruthy();
});

test("deslizar hacia abajo desde el título la cierra una sola vez", () => {
  const onClose = openSheet();
  swipe(screen.getByRole("heading", { name: "Nómina" }), 0, 200);
  expect(onClose).toHaveBeenCalledTimes(1);
});

test("deslizar hacia abajo sobre una opción la cierra", () => {
  const onClose = openSheet();
  swipe(screen.getByRole("button", { name: "Editar cuenta" }), 0, 200);
  expect(onClose).toHaveBeenCalledTimes(1);
});

test.each([
  ["hacia arriba", 0, -200],
  ["de lado", 200, 60],
  ["muy poco", 0, 20],
])("deslizar %s no la cierra", (_how, right, down) => {
  const onClose = openSheet();
  swipe(screen.getByRole("heading", { name: "Nómina" }), right, down);
  expect(onClose).not.toHaveBeenCalled();
});

test.each([
  ["rápido", 80, 1],
  ["despacio", 400, 0],
])("un tirón corto y %s, de %i ms, la cierra %i veces", (_how, ms, times) => {
  const onClose = openSheet();
  const title = screen.getByRole("heading", { name: "Nómina" });
  fireAt(0, title, createEvent.touchStart(title, touch(100, 100)));
  fireAt(ms, title, createEvent.touchMove(title, touch(100, 160)));
  fireAt(ms, title, createEvent.touchEnd(title));
  expect(onClose).toHaveBeenCalledTimes(times);
});

test("al apoyar otro dedo a medio bajar, la hoja regresa a su lugar y no se cierra", () => {
  const onClose = openSheet();
  const title = screen.getByRole("heading", { name: "Nómina" });
  const panel = title.parentElement?.parentElement as HTMLElement;
  fireEvent.touchStart(title, touch(100, 100));
  fireEvent.touchMove(title, touch(100, 150));
  expect(panel.style.transform).toBe("translateY(50px)");
  fireEvent.touchStart(title, {
    touches: [
      { clientX: 100, clientY: 150 },
      { clientX: 200, clientY: 150 },
    ],
  });
  expect(panel.style.transform).toBe("");
  expect(panel.style.transition).toBe("");
  fireEvent.touchEnd(title);
  expect(onClose).not.toHaveBeenCalled();
});

test("con el contenido a medio recorrer, deslizar hacia abajo solo lo recorre", () => {
  const onClose = openSheet();
  const option = screen.getByRole("button", { name: "Editar cuenta" });
  (option.parentElement as HTMLElement).scrollTop = 80;
  swipe(option, 0, 200);
  expect(onClose).not.toHaveBeenCalled();
});

test("deslizar sobre un campo no la cierra, ni sobre las opciones mientras se escribe", async () => {
  const onClose = openSheet();
  swipe(screen.getByRole("textbox", { name: "Nombre" }), 0, 200);
  await userEvent.click(screen.getByRole("textbox", { name: "Nombre" }));
  swipe(screen.getByRole("button", { name: "Editar cuenta" }), 0, 200);
  expect(onClose).not.toHaveBeenCalled();
});
