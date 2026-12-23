import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Template } from "contract";
import { choose, field, fill, setDate } from "@/test/fields";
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

export const setNextDate = (value: string) => setDate("Próxima fecha", value);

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
