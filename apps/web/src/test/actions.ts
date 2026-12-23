import { act, fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vite-plus/test";

type Name = string | RegExp;

export const button = (name: Name) => screen.findByRole<HTMLButtonElement>("button", { name });
export const link = (name: Name) => screen.findByRole("link", { name });
/** El título de la pantalla abierta. */
export const title = (name: Name) => screen.findByRole("heading", { level: 1, name });

export const tap = async (name: Name) => userEvent.click(await button(name));
/** Dos toques antes de que React vuelva a pintar, cuando el botón todavía no se ve deshabilitado. */
export async function tapTwice(name: Name) {
  const target = await button(name);
  act(() => {
    target.click();
    target.click();
  });
}
export const follow = async (name: Name) => userEvent.click(await link(name));

/** Toca una por una las teclas del teclado de la app. */
export async function typeAmount(keys: string) {
  for (const key of keys) await tap(key === "." ? "Punto decimal" : key);
}
/** El monto que se va tecleando, como se lee. */
export const typedAmount = async () =>
  (await screen.findByRole("status", { name: "Monto" })).textContent;

/** Un botón de la hoja con ese nombre: puede llamarse igual que uno de la pantalla de atrás. */
export const sheetButton = async (sheet: string, name: Name) =>
  within(await screen.findByRole("dialog", { name: sheet })).getByRole("button", { name });
export const tapInSheet = async (sheet: string, name: Name) =>
  userEvent.click(await sheetButton(sheet, name));

/** Los errores a la vista. Vacía si no hay. */
export const alerts = () => screen.queryAllByRole("alert").map(({ textContent }) => textContent);

/** Lo que se puede tocar en una hoja, sin su «Cerrar», que es un icono. */
export const sheetOptions = async (name: string) =>
  within(await screen.findByRole("dialog", { name }))
    .getAllByRole("button")
    .map(({ textContent }) => textContent)
    .filter(Boolean);

/** Se vuelve a la app a esa hora. El reloj falso lo declara la prueba. */
export function resumeAt(now: Date) {
  vi.setSystemTime(now);
  fireEvent(document, new Event("visibilitychange", { bubbles: true }));
}
