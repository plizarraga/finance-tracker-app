import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vite-plus/test";
import { buildAccount } from "@/features/accounts/test/account.factory";
import { buildCategory } from "@/features/categories/test/category.factory";
import { buildTemplate } from "@/features/templates/test/template.factory";
import { openApp } from "@/test/open-app";
import { USER, signedInApi } from "@/test/signed-in-api";
import { fail, type Handler, stubApi } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import { SAVED_DATA_KEY } from "./saved-data.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

const API: Record<string, Handler> = {
  ...signedInApi({
    accounts: () => [buildAccount({ id: testId(101), name: "Nómina", balanceCents: 987_654 })],
    categories: () => [buildCategory({ id: testId(201), name: "Servicios" })],
  }),
  "/templates": () => ({ templates: [buildTemplate({ name: "Celular" })] }),
};
const never = () => new Promise(() => {});
const saved = () => localStorage.getItem(SAVED_DATA_KEY);

/** Abre la app con conexión, para que guarde, y la cierra. */
async function openOnce() {
  const { unmount } = openApp("/registrar");
  await screen.findByText("Celular");
  await waitFor(() => expect(saved()).toContain("Celular"));
  unmount();
}

beforeEach(() => void stubApi(API));

test("la segunda vez se ve sin esperar a la API", async () => {
  await openOnce();
  stubApi({ "/session": never, "/accounts": never, "/categories": never, "/templates": never });
  openApp("/registrar");
  await screen.findByText("Celular");
  expect(screen.getByText("Nómina")).toBeTruthy();
});

test("en el teléfono no queda ningún saldo ni el correo", async () => {
  await openOnce();
  expect(saved()).not.toContain("987654");
  expect(saved()).not.toContain(USER.email);
});

test("si la sesión ya no vale, pide iniciarla y borra lo guardado", async () => {
  await openOnce();
  stubApi({ ...API, "/session": () => fail(401), "/templates": () => fail(401) });
  openApp("/registrar");
  await screen.findByRole("heading", { level: 1, name: "Inicia sesión" });
  expect(saved()).toBeNull();
});

test("se borra al cerrar sesión", async () => {
  await openOnce();
  stubApi({ ...API, "POST /auth/sign-out": () => undefined });
  openApp("/cuentas/ajustes");
  await userEvent.click(await screen.findByRole("button", { name: "Cerrar sesión" }));
  await screen.findByRole("heading", { level: 1, name: "Inicia sesión" });
  expect(saved()).toBeNull();
});

test("si la sesión vence, quien entra después no ve ni reenvía nada de quien estaba", async () => {
  const signedIn = {
    ...API,
    "POST /movements": () => {
      throw new TypeError("Failed to fetch");
    },
  };
  stubApi(signedIn);
  openApp("/registrar");
  await userEvent.click(await screen.findByRole("button", { name: /^Celular/ }));
  await screen.findByText(/No se guardó Celular/);
  expect(JSON.stringify(localStorage)).toContain("Celular");

  stubApi({ ...signedIn, "/templates": () => fail(401) });
  await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
  await screen.findByRole("heading", { level: 1, name: "Inicia sesión" });
  expect(JSON.stringify(localStorage)).not.toContain("Celular");

  stubApi({
    ...API,
    "POST /auth/sign-in/email": () => ({}),
    "/accounts": never,
    "/categories": never,
    "/templates": never,
  });
  await userEvent.type(screen.getByLabelText("Correo"), "otra@example.com");
  await userEvent.type(screen.getByLabelText("Contraseña"), "una-clave-inventada{Enter}");
  await screen.findByRole("heading", { level: 1, name: "¿Qué registras?" });
  expect(screen.queryByText("Celular")).toBeNull();
  expect(screen.queryByText(/No se guardó/)).toBeNull();
});

test.each([
  ["no es JSON", () => "{"],
  ["es de otra versión", (text: string) => text.replace('"version":1', '"version":0')],
  ["le falta un campo", (text: string) => text.replace('"pinned":false,', "")],
  ["un campo cambió de tipo", (text: string) => text.replace('"cents":30000', '"cents":"300"')],
])("un dato guardado que %s se descarta, y la app abre igual", async (_case, damage) => {
  await openOnce();
  const damaged = damage(saved() ?? "");
  expect(damaged).not.toBe(saved());
  localStorage.setItem(SAVED_DATA_KEY, damaged);
  stubApi({ ...API, "/templates": () => ({ templates: [buildTemplate({ name: "Internet" })] }) });
  openApp("/registrar");
  await screen.findByText("Internet");
  expect(screen.queryByText("Celular")).toBeNull();
});
