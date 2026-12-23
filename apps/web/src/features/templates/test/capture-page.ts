import { fireEvent, screen } from "@testing-library/react";
import type { Template } from "contract";
import { button, tap } from "@/test/actions";
import { openApp } from "@/test/open-app";
import { type BlankCaptureState, BLANK_CAPTURE_PATH, capturePath } from "../template-paths.ts";
import { type TemplateApiOptions, templateApi } from "./template-api.ts";

/** Abre Capturar con esa plantilla, desde Registrar. */
export async function openCapture(template: Template) {
  const api = templateApi({ templates: [template] });
  const router = openApp("/registrar", capturePath(template.id));
  await button("Fecha: Hoy");
  return { ...api, router };
}

/** Abre la captura sin plantilla, desde Registrar. */
export async function openBlank(options?: TemplateApiOptions) {
  const api = templateApi(options);
  const router = openApp("/registrar", BLANK_CAPTURE_PATH);
  await button("Fecha: Hoy");
  return { ...api, router };
}

/** Abre la captura sin plantilla desde otra pantalla, que ya sabe parte de lo que falta. */
export async function openBlankFrom(
  path: string,
  start: BlankCaptureState["start"],
  options?: TemplateApiOptions,
) {
  const api = templateApi(options);
  const router = openApp(path);
  await screen.findByRole("heading", { level: 1 });
  await router.navigate(BLANK_CAPTURE_PATH, { state: { start } satisfies BlankCaptureState });
  await button("Fecha: Hoy");
  return { ...api, router };
}

/** Elige la categoría con el botón que ya la pide. */
export async function chooseCategory(name: string) {
  await tap("Elige la categoría");
  await tap(name);
}

/** Escribe una fecha en la hoja abierta. */
export const typeDate = async (value: string) =>
  fireEvent.change(await screen.findByLabelText("Otra fecha"), { target: { value } });
