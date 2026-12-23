import { fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

/** Por su etiqueta y no por su rol, porque una contraseña y una fecha no tienen. */
export const field = (label: string) => screen.findByLabelText<HTMLInputElement>(label);
export const valueOf = async (label: string) => (await field(label)).value;

/** El error que describe a ese campo. `undefined` si no tiene. Falla si el campo no se marca como inválido a la par. */
export async function errorOf(label: string) {
  const input = await field(label);
  const describedBy = input.getAttribute("aria-describedby");
  const error = screen.queryAllByRole("alert").find(({ id }) => id && id === describedBy);
  if ((input.getAttribute("aria-invalid") === "true") !== !!error)
    throw new Error(`«${label}» no se marca como inválido a la par de su error`);
  return error?.textContent;
}

export async function fill(label: string, text: string) {
  const input = await field(label);
  await userEvent.clear(input);
  await userEvent.type(input, text);
}
/** Un campo de fecha entrega el día completo, no letra por letra. */
export const setDate = async (label: string, date: string) =>
  void fireEvent.change(await field(label), { target: { value: date } });
export const choose = async (label: string, option: string) =>
  userEvent.selectOptions(await field(label), option);

export const optionsOf = async (label: string) =>
  within(await field(label))
    .getAllByRole("option")
    .map(({ textContent }) => textContent);
