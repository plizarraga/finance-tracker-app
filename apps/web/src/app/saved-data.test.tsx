import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vite-plus/test";
import { makeAccount, makeCategory } from "@/features/movements/test/movement.factory";
import { makeTemplate } from "@/features/templates/test/template.factory";
import { openApp } from "@/test/open-app";
import { fail, stubApi } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import { SAVED_DATA_KEY } from "./saved-data.ts";

vi.mock("virtual:pwa-register/react", () => ({
  useRegisterSW: () => ({ needRefresh: [false, () => {}], updateServiceWorker: () => {} }),
}));

const API = {
  "/session": () => ({ user: { name: "Prueba", email: "prueba@example.com" } }) as unknown,
  "/accounts": () => ({
    accounts: [makeAccount(testId(101), "Nómina", { balanceCents: 987_654 })],
  }),
  "/categories": () => ({ categories: [makeCategory(testId(201), "Servicios")] }),
  "/templates": () => ({ templates: [makeTemplate({ name: "Celular" })] }) as unknown,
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
  expect(saved()).not.toContain("prueba@example.com");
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
  ["es de otra versión", (text: string) => text.replace(/"version":\d+/, '"version":1')],
  ["le falta un campo", (text: string) => text.replace('"pinned":false,', "")],
  ["un campo cambió de tipo", (text: string) => text.replace('"cents":30000', '"cents":"300"')],
])("un dato guardado que %s se descarta, y la app abre igual", async (_case, damage) => {
  await openOnce();
  const damaged = damage(saved() ?? "");
  expect(damaged).not.toBe(saved());
  localStorage.setItem(SAVED_DATA_KEY, damaged);
  stubApi({ ...API, "/templates": () => ({ templates: [makeTemplate({ name: "Internet" })] }) });
  openApp("/registrar");
  await screen.findByText("Internet");
  expect(screen.queryByText("Celular")).toBeNull();
});
