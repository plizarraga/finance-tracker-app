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

const heading = () => screen.getByRole("heading", { name: "Nómina" });
const option = () => screen.getByRole("button", { name: "Editar cuenta" });
/** Lo que se mueve con el dedo y lo que se recorre no tienen rol: se llega a ellos por lo que contienen. */
const panel = () => heading().parentElement?.parentElement as HTMLElement;
const content = () => option().parentElement as HTMLElement;

/** Baja la hoja 50 px con un dedo y apoya otro. */
function restSecondFinger() {
  fireEvent.touchStart(heading(), touch(100, 100));
  fireEvent.touchMove(heading(), touch(100, 150));
  const lowered = panel().style.transform;
  fireEvent.touchStart(heading(), {
    touches: [
      { clientX: 100, clientY: 150 },
      { clientX: 200, clientY: 150 },
    ],
  });
  return lowered;
}

test("la hoja dice de qué es, y su subtítulo la describe", () => {
  openSheet();

  expect(screen.getByRole("dialog", { name: "Nómina", description: "Banco" })).toBeTruthy();
});

test("el gesto de volver o Escape la cierran, pero no cancelar el selector de archivos de adentro", () => {
  const onClose = openSheet();
  const cancel = () => new Event("cancel", { bubbles: true });

  fireEvent(screen.getByRole("textbox", { name: "Nombre" }), cancel());
  const afterInside = onClose.mock.calls.length;
  fireEvent(screen.getByRole("dialog"), cancel());

  expect(afterInside).toBe(0);
  expect(onClose).toHaveBeenCalledTimes(1);
});

test("deslizar hacia abajo desde el título la cierra una sola vez", () => {
  const onClose = openSheet();

  swipe(heading(), 0, 200);

  expect(onClose).toHaveBeenCalledTimes(1);
});

test("deslizar hacia abajo sobre una opción la cierra", () => {
  const onClose = openSheet();

  swipe(option(), 0, 200);

  expect(onClose).toHaveBeenCalledTimes(1);
});

test.each([
  ["hacia arriba", 0, -200],
  ["de lado", 200, 60],
  ["muy poco", 0, 20],
])("deslizar %s no la cierra", (_how, right, down) => {
  const onClose = openSheet();

  swipe(heading(), right, down);

  expect(onClose).not.toHaveBeenCalled();
});

test.each([
  ["rápido", 80, 1],
  ["despacio", 400, 0],
])("un tirón corto y %s, de %i ms, la cierra %i veces", (_how, ms, times) => {
  const onClose = openSheet();
  const title = heading();

  fireAt(0, title, createEvent.touchStart(title, touch(100, 100)));
  fireAt(ms, title, createEvent.touchMove(title, touch(100, 160)));
  fireAt(ms, title, createEvent.touchEnd(title));

  expect(onClose).toHaveBeenCalledTimes(times);
});

test("la hoja baja con el dedo, y al apoyar otro regresa a su lugar", () => {
  openSheet();

  const lowered = restSecondFinger();

  expect(lowered).toBe("translateY(50px)");
  expect(panel().style).toMatchObject({ transform: "", transition: "" });
});

test("al levantar los dedos después de apoyar otro no se cierra", () => {
  const onClose = openSheet();
  restSecondFinger();

  fireEvent.touchEnd(heading());

  expect(onClose).not.toHaveBeenCalled();
});

test("con el contenido a medio recorrer, deslizar hacia abajo solo lo recorre", () => {
  const onClose = openSheet();
  content().scrollTop = 80;

  swipe(option(), 0, 200);

  expect(onClose).not.toHaveBeenCalled();
});

test("deslizar sobre un campo no la cierra", () => {
  const onClose = openSheet();

  swipe(screen.getByRole("textbox", { name: "Nombre" }), 0, 200);

  expect(onClose).not.toHaveBeenCalled();
});

test("deslizar sobre las opciones mientras se escribe no la cierra", async () => {
  const onClose = openSheet();
  await userEvent.click(screen.getByRole("textbox", { name: "Nombre" }));

  swipe(option(), 0, 200);

  expect(onClose).not.toHaveBeenCalled();
});
