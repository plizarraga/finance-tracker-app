import { fireEvent, render, screen } from "@testing-library/react";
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
