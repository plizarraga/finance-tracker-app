import { fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Template } from "contract";
import { openApp } from "@/test/open-app";
import { NEW_TEMPLATE_PATH, templatePath, TEMPLATES_PATH } from "../template-paths.ts";
import { templateApi } from "./template-api.ts";

/** Abre «Nueva plantilla» desde la lista. */
export function openNew() {
  const api = templateApi();
  return { ...api, router: openApp(TEMPLATES_PATH, NEW_TEMPLATE_PATH) };
}

/** Abre esa plantilla desde la lista. */
export function openEdit(template: Template) {
  const api = templateApi({ templates: [template] });
  return { ...api, router: openApp(TEMPLATES_PATH, templatePath(template.id)) };
}

export const field = (label: string) => screen.findByLabelText<HTMLInputElement>(label);
export const valueOf = async (label: string) => (await field(label)).value;

export async function fill(label: string, text: string) {
  const input = await field(label);
  await userEvent.clear(input);
  await userEvent.type(input, text);
}
export const choose = async (label: string, option: string) =>
  userEvent.selectOptions(await field(label), option);
export const setNextDate = async (value: string) =>
  fireEvent.change(await field("Próxima fecha"), { target: { value } });

export async function chooseCategory(name: string) {
  await userEvent.click(await field("Categoría"));
  const sheet = within(await screen.findByRole("dialog"));
  await userEvent.click(await sheet.findByRole("button", { name }));
}

/** Lo que pide una plantilla nueva para guardarse. */
export async function fillNew(name: string, category: string, account: string) {
  await fill("Nombre", name);
  await chooseCategory(category);
  await choose("Cuenta", account);
}

export const optionsOf = async (label: string) =>
  within(await field(label))
    .getAllByRole("option")
    .map(({ textContent }) => textContent);
