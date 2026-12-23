import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { addDays, localDate } from "contract";
import { beforeEach, expect, test, vi } from "vite-plus/test";
import { makeAccount, makeCategory } from "@/features/movements/test/movement.factory";
import { shortDate } from "@/shared/utils/dates";
import { openApp } from "@/test/open-app";
import { stubApi } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import { makeTemplate } from "../test/template.factory.ts";

vi.mock("virtual:pwa-register/react", () => ({
  useRegisterSW: () => ({ needRefresh: [false, () => {}], updateServiceWorker: () => {} }),
}));

const TODAY = localDate(new Date());
const PHONE = makeTemplate({
  name: "Teléfono",
  repeatMonths: 1,
  nextDate: addDays(TODAY, 3),
  anchorDay: 22,
});
const COFFEE = makeTemplate({ id: testId(302), name: "Café", cents: 5_750, lastUsedAt: 9 });

let templates = [PHONE, COFFEE];
let puts: unknown[];

beforeEach(() => {
  templates = [PHONE, COFFEE];
  puts = [];
  stubApi({
    "/session": () => ({ user: { name: "Prueba", email: "prueba@example.com" } }),
    "/accounts": () => ({ accounts: [makeAccount(testId(101), "Nómina")] }),
    "/categories": () => ({ categories: [makeCategory(testId(201), "Servicios")] }),
    "/templates": () => ({ templates }),
    "PUT /templates/:id": (_query, body, id) => {
      puts.push(body);
      templates = templates.map((old) => (old.id === id ? { ...old, ...(body as object) } : old));
      return templates.find((template) => template.id === id);
    },
    "POST /movements": (_query, body) => ({ movement: body }),
  });
});

const rows = async () =>
  within(await screen.findByRole("list"))
    .getAllByRole("listitem")
    .map((row) => row.textContent);

test("están todas, en el orden de Registrar y con cada cuánto se repiten", async () => {
  openApp("/registrar/plantillas");
  expect(await rows()).toEqual([
    "CaféNóminaGasto, −$57.50",
    `TeléfonoCada mes, el 22\u00a0· NóminaGasto, −$300${shortDate(PHONE.nextDate ?? "")}`,
  ]);
});

test("busca sin acentos, y si no hay ninguna lo dice", async () => {
  openApp("/registrar/plantillas");
  const field = await screen.findByRole("searchbox", { name: "Buscar plantilla" });
  await userEvent.type(field, "telefono");
  expect(await rows()).toHaveLength(1);
  await userEvent.type(field, " x");
  await screen.findByText("No tienes una plantilla con ese nombre.");
  await userEvent.click(screen.getByRole("button", { name: "Borrar búsqueda" }));
  expect(await rows()).toHaveLength(2);
});

test("tocar una la registra igual que en Registrar", async () => {
  openApp("/registrar/plantillas");
  await userEvent.click(await screen.findByRole("button", { name: /^Café/ }));
  await screen.findByText("Café, $57.50 guardado");
});

test("«Saltar esta vez» solo sale en las que se repiten", async () => {
  openApp("/registrar/plantillas");
  await userEvent.click(await screen.findByRole("button", { name: "Opciones de Café" }));
  await screen.findByRole("dialog", { name: "Café" });
  expect(screen.queryByRole("button", { name: "Saltar esta vez" })).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Cerrar" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await userEvent.click(screen.getByRole("button", { name: "Opciones de Teléfono" }));
  await screen.findByRole("button", { name: "Saltar esta vez" });
});

test("fijar arriba parte de lo más nuevo y no regresa una fecha que ya avanzó", async () => {
  openApp("/registrar/plantillas");
  await userEvent.click(await screen.findByRole("button", { name: "Opciones de Teléfono" }));
  const advanced = addDays(TODAY, 33);
  templates = [{ ...PHONE, nextDate: advanced }, COFFEE];
  await userEvent.click(await screen.findByRole("button", { name: "Fijar arriba" }));
  await screen.findByText("Teléfono quedó arriba");
  expect(puts).toEqual([expect.objectContaining({ pinned: true, nextDate: advanced })]);
  await waitFor(async () => expect((await rows())[0]).toContain("Teléfono"), { timeout: 2_000 });
});
