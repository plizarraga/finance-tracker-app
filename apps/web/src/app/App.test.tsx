import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter } from "react-router";
import { beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { openApp } from "@/test/open-app";
import { App } from "./App.tsx";
import { RouteError } from "./router/RouteError.tsx";

vi.mock("virtual:pwa-register/react", () => ({
  useRegisterSW: () => ({ needRefresh: [false, () => {}], updateServiceWorker: () => {} }),
}));

const USER = { name: "Prueba", email: "prueba@example.com" };
const json = (status: number, body: unknown) => Response.json(body, { status });

const SIGNED_IN: Record<string, unknown> = {
  "/session": { user: USER },
  "/accounts": { accounts: [] },
  "/categories": { categories: [] },
  "/movements": { movements: [], nextCursor: null },
};

/** Una API de mentira con una sesión que se abre y se cierra. */
let signedIn: boolean;
let online: boolean;
let signInResponse: () => Response;

beforeEach(() => {
  signedIn = false;
  online = true;
  signInResponse = () => {
    signedIn = true;
    return new Response(null, { status: 204 });
  };
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    if (!online) throw new TypeError("Failed to fetch");
    const { pathname } = new URL(input instanceof Request ? input.url : input);
    if (pathname === "/api/v1/auth/sign-in/email") return signInResponse();
    if (pathname === "/api/v1/auth/sign-out") {
      signedIn = false;
      return new Response(null, { status: 204 });
    }
    if (signedIn) return json(200, SIGNED_IN[pathname.replace("/api/v1", "")]);
    return json(401, { error: { code: "unauthorized", message: "Inicia sesión para continuar." } });
  });
});

const heading = (name: string) => screen.findByRole("heading", { level: 1, name });

async function signIn() {
  await userEvent.type(await screen.findByLabelText("Correo"), USER.email);
  await userEvent.type(screen.getByLabelText("Contraseña"), "una-clave-de-prueba");
  await userEvent.click(screen.getByRole("button", { name: "Entrar" }));
}

describe("inicio de sesión", () => {
  test("sin sesión pide iniciarla y después vuelve a la pantalla que se quería abrir", async () => {
    const router = openApp("/cuentas");
    await heading("Inicia sesión");
    await signIn();
    await heading("Cuentas");
    expect(router.state.location.pathname).toBe("/cuentas");
  });

  test("con datos equivocados lo dice y conserva el correo", async () => {
    signInResponse = () =>
      json(401, { error: { code: "invalid_credentials", message: "Los datos no son correctos." } });
    openApp("/login");
    await signIn();
    expect((await screen.findByRole("alert")).textContent).toBe("Los datos no son correctos.");
    expect((screen.getByLabelText("Correo") as HTMLInputElement).value).toBe(USER.email);
  });

  test("sin conexión lo dice, en vez de culpar a los datos", async () => {
    openApp("/login");
    await heading("Inicia sesión");
    online = false;
    await signIn();
    expect((await screen.findByRole("alert")).textContent).toContain("No hay conexión");
  });

  test("con sesión abierta, la pantalla de inicio de sesión lleva a Registrar", async () => {
    signedIn = true;
    openApp("/login");
    await heading("¿Qué registras?");
  });
});

describe("con sesión", () => {
  beforeEach(() => {
    signedIn = true;
  });

  test("abre en Registrar y las pestañas llevan a Movimientos y Cuentas", async () => {
    openApp("/");
    await heading("¿Qué registras?");
    const nav = screen.getByRole("navigation", { name: "Principal" });
    expect([...nav.querySelectorAll("a")].map((a) => a.textContent)).toEqual([
      "Registrar",
      "Movimientos",
      "Cuentas",
    ]);

    await userEvent.click(screen.getByRole("link", { name: "Movimientos" }));
    await heading("Movimientos");
    const current = screen.getByRole("link", { name: "Movimientos" });
    expect(current.getAttribute("aria-current")).toBe("page");

    await userEvent.click(screen.getByRole("link", { name: "Cuentas" }));
    await heading("Cuentas");
  });

  test("se cierra sesión desde el engrane de Cuentas", async () => {
    openApp("/cuentas");
    await userEvent.click(await screen.findByRole("link", { name: "Preferencias" }));
    await userEvent.click(await screen.findByRole("button", { name: "Cerrar sesión" }));
    await heading("Inicia sesión");
    expect(signedIn).toBe(false);
  });

  test("si no se pudo cerrar la sesión, lo dice y la deja abierta", async () => {
    openApp("/cuentas/ajustes");
    const button = await screen.findByRole("button", { name: "Cerrar sesión" });
    online = false;
    await userEvent.click(button);
    expect((await screen.findByRole("alert")).textContent).toContain("No hay conexión");
  });

  test("si no hay conexión al abrir, ofrece reintentar sin sacar a la persona", async () => {
    online = false;
    openApp("/movimientos");
    await heading("Sin conexión");
    online = true;
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await heading("Movimientos");
  });

  test("una dirección que no existe ofrece volver al inicio", async () => {
    openApp("/no-existe");
    await heading("Esta página no existe");
    await userEvent.click(screen.getByRole("link", { name: "Ir a Registrar" }));
    await heading("¿Qué registras?");
  });
});

test("si una pantalla falla al cargar, ofrece recargar con la versión nueva", async () => {
  const reloadFresh = vi.fn();
  vi.stubGlobal("reloadFresh", reloadFresh);
  vi.spyOn(console, "error").mockImplementation(() => {});
  const broken = [
    {
      ErrorBoundary: RouteError,
      children: [{ path: "/", lazy: () => Promise.reject(new TypeError("Importing failed")) }],
    },
  ];
  render(<App router={createMemoryRouter(broken)} />);
  await heading("Algo falló");
  await userEvent.click(screen.getByRole("button", { name: "Recargar" }));
  await waitFor(() => expect(reloadFresh).toHaveBeenCalledOnce());
});
