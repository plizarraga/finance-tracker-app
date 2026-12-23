import { screen, within } from "@testing-library/react";
import { openApp } from "@/test/open-app";
import { COFFEE, GROCERIES, PHONE_DUE } from "./december-templates.ts";
import { templateApi } from "./template-api.ts";

/** Abre Registrar, con el Celular que toca hoy y otras dos si no se dicen otras. */
export function openRegister(templates = [PHONE_DUE, COFFEE, GROCERIES]) {
  const api = templateApi({ templates });
  return { ...api, router: openApp("/registrar") };
}

/** Los renglones de «Te toca» o de «Plantillas». */
export const rowsIn = async (section: string) =>
  within(await screen.findByRole("region", { name: section }))
    .getAllByRole("listitem")
    .map(({ textContent }) => textContent);
