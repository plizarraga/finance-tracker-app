import { screen, waitFor, within } from "@testing-library/react";
import type { Template } from "contract";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import {
  ARCHIVED_ACCOUNT,
  ARCHIVED_CATEGORY,
  COFFEE,
  NOON,
  PHONE_DUE,
} from "../test/december-templates.ts";
import { openRegister } from "../test/register-page.ts";
import { templateApi } from "../test/template-api.ts";
import { alerts, button, follow, resumeAt, tap, title } from "@/test/actions";
import { openApp } from "@/test/open-app";
import { held, stubApi } from "@/test/stub-api";
import { signedInApi } from "@/test/signed-in-api";
import { testId } from "@/test/test-id";
import { onDesktop } from "@/test/viewport";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOON }));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Hoy es 22 de diciembre. */
const LATE = { ...PHONE_DUE, id: testId(311), name: "Renta", nextDate: "2026-10-03", anchorDay: 3 };
const TOMORROW = { ...PHONE_DUE, id: testId(312), name: "Internet", nextDate: "2026-12-23" };
const dueToday = (count: number): Template[] =>
  Array.from({ length: count }, (_, index) => ({ ...PHONE_DUE, id: testId(400 + index) }));

const bar = async () => within(await screen.findByRole("navigation", { name: "Principal" }));
/** El enlace a Registrar: cómo se llama y lo que se ve en él. */
const registerLink = async () => (await bar()).getByRole("link", { name: /^Registrar/ });
const nameOf = (link: HTMLElement) => link.getAttribute("aria-label") ?? link.textContent;
const nameIsNow = (name: string) =>
  waitFor(async () => expect(nameOf(await registerLink())).toBe(name));

/** Una pantalla que no usa las plantillas, ya con su respuesta. */
async function openTheme(templates: Template[]) {
  const api = templateApi({ templates });
  openApp("/cuentas/ajustes/tema");
  await title("Apariencia");
  await waitFor(() => expect(api.requests).toContain("/templates"));
  return api;
}

test.each([
  ["una", [PHONE_DUE], "Registrar, 1 plantilla toca", "1"],
  [
    "la de hoy y la atrasada, una vez cada una",
    [PHONE_DUE, LATE],
    "Registrar, 2 plantillas tocan",
    "2",
  ],
  ["nueve", dueToday(9), "Registrar, 9 plantillas tocan", "9"],
  ["más de nueve", dueToday(12), "Registrar, 12 plantillas tocan", "9+"],
  ["solo las que ya tocan", [PHONE_DUE, TOMORROW, COFFEE], "Registrar, 1 plantilla toca", "1"],
  [
    "también las de algo archivado",
    [
      { ...PHONE_DUE, accountId: ARCHIVED_ACCOUNT },
      { ...LATE, categoryId: ARCHIVED_CATEGORY },
    ],
    "Registrar, 2 plantillas tocan",
    "2",
  ],
])("desde otra pantalla cuenta %s", async (_case, templates, name, shown) => {
  await openTheme(templates);

  await nameIsNow(name);

  expect(within(await registerLink()).getByText(shown)).toBeTruthy();
});

test("en la computadora va en el botón Registrar y no en Plantillas", async () => {
  onDesktop();
  await openTheme([PHONE_DUE, LATE]);

  await nameIsNow("Registrar, 2 plantillas tocan");

  expect(within(await registerLink()).getByText("2")).toBeTruthy();
  expect((await bar()).getByRole("link", { name: "Plantillas" }).textContent).toBe("Plantillas");
});

test("sin ninguna que toque no se ve", async () => {
  openRegister([TOMORROW, COFFEE]);

  await button(/^Internet/);

  expect((await registerLink()).textContent).toBe("Registrar");
  expect(nameOf(await registerLink())).toBe("Registrar");
});

test("mientras las plantillas cargan no se ve, y la pantalla no las espera", async () => {
  const templates = held({ templates: [PHONE_DUE] });
  stubApi({ ...signedInApi(), "/templates": templates.respond });
  openApp("/cuentas/ajustes/tema");
  await title("Apariencia");
  const before = nameOf(await registerLink());

  await templates.release();

  expect(before).toBe("Registrar");
  await nameIsNow("Registrar, 1 plantilla toca");
});

test("si las plantillas no cargan no se ve, ni sale un error en otras pantallas", async () => {
  openRegister([PHONE_DUE]).goDown();
  await button("Reintentar");
  const onRegister = nameOf(await registerLink());

  await follow("Tú");
  await title("Tú");

  expect(onRegister).toBe("Registrar");
  expect((await registerLink()).textContent).toBe("Registrar");
  expect(alerts()).toEqual([]);
});

test("sin sesión no pide las plantillas", async () => {
  const requests = stubApi({ "/session": () => ({ user: null }) });
  openApp("/cuentas");

  await title("Inicia sesión");

  expect(requests).not.toContain("/templates");
});

test("baja al registrar y vuelve al deshacer", async () => {
  const { changeTemplates } = openRegister([PHONE_DUE, LATE]);
  await nameIsNow("Registrar, 2 plantillas tocan");

  // La API de mentira no mueve la fecha al registrar ni al deshacer.
  changeTemplates([{ ...PHONE_DUE, nextDate: "2027-01-22" }, LATE]);
  await tap(/^Celular/);
  await nameIsNow("Registrar, 1 plantilla toca");
  changeTemplates([PHONE_DUE, LATE]);
  await tap("Deshacer");

  await nameIsNow("Registrar, 2 plantillas tocan");
});

test("se quita al saltar la última y vuelve al deshacer", async () => {
  openRegister([PHONE_DUE, COFFEE]);
  await nameIsNow("Registrar, 1 plantilla toca");

  await tap("Opciones de Celular");
  await tap("Saltar esta vez");
  await nameIsNow("Registrar");
  await tap("Deshacer");

  await nameIsNow("Registrar, 1 plantilla toca");
});

test("lo registrado sin conexión ya no cuenta, aunque siga por enviar", async () => {
  const { disconnect, stored } = openRegister([PHONE_DUE, LATE]);
  await nameIsNow("Registrar, 2 plantillas tocan");
  disconnect();

  await tap(/^Celular/);

  await nameIsNow("Registrar, 1 plantilla toca");
  expect(stored()).toEqual([]);
});

test("al cambiar el día con la app abierta cuenta las que empiezan a tocar", async () => {
  await openTheme([PHONE_DUE, TOMORROW]);
  await nameIsNow("Registrar, 1 plantilla toca");

  resumeAt(new Date("2026-12-23T08:00:00"));

  await nameIsNow("Registrar, 2 plantillas tocan");
});
