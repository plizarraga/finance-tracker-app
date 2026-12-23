import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

type Name = string | RegExp;

export const button = (name: Name) => screen.findByRole<HTMLButtonElement>("button", { name });
export const link = (name: Name) => screen.findByRole("link", { name });
/** El título de la pantalla abierta. */
export const title = (name: Name) => screen.findByRole("heading", { level: 1, name });

export const tap = async (name: Name) => userEvent.click(await button(name));
export const follow = async (name: Name) => userEvent.click(await link(name));

/** Toca una por una las teclas del teclado de la app. */
export async function typeAmount(keys: string) {
  for (const key of keys) await tap(key === "." ? "Punto decimal" : key);
}
/** El monto que se va tecleando, como se lee. */
export const typedAmount = async () =>
  (await screen.findByRole("status", { name: "Monto" })).textContent;

/** Los errores a la vista. Vacía si no hay. */
export const alerts = () => screen.queryAllByRole("alert").map(({ textContent }) => textContent);
