import { screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vite-plus/test";
import { buildAccount } from "@/features/accounts/test/account.factory";
import { signIn } from "@/features/auth/test/login-form";
import { buildCategory } from "@/features/categories/test/category.factory";
import { buildTemplate } from "@/features/templates/test/template.factory";
import { resumeAt, tap, title } from "@/test/actions";
import { openApp } from "@/test/open-app";
import { USER, signedInApi } from "@/test/signed-in-api";
import { fail, type Handler, held, offline, stubApi } from "@/test/stub-api";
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
const NOTHING_ARRIVES = { "/accounts": never, "/categories": never, "/templates": never };

const saved = () => localStorage.getItem(SAVED_DATA_KEY) ?? "";
/** Todo lo que hay en el teléfono, también lo que quedó sin guardar. */
const phone = () => JSON.stringify(localStorage);

/** Abre la app con conexión, para que guarde, y la cierra. */
async function openOnce() {
  stubApi(API);
  const { unmount } = openApp("/registrar");
  await screen.findByText("Celular");
  await waitFor(() => {
    if (!saved().includes("Celular")) throw new Error("Todavía no guarda lo que se ve");
  });
  unmount();
}

/** Cambia lo guardado, como si lo hubiera dejado así otra versión o una falla. */
function damageSaved(damage: (text: string) => string) {
  const damaged = damage(saved());
  if (damaged === saved()) throw new Error("Lo guardado quedó igual");
  localStorage.setItem(SAVED_DATA_KEY, damaged);
}

/** La sesión vence con el Celular por enviar. */
async function expireWithUnsent() {
  const api = { ...API, "/templates": () => fail(401), "/session": () => fail(401) };
  stubApi({ ...API, "POST /movements": offline });
  openApp("/registrar");
  await tap(/^Celular/);
  await screen.findByText("1 por enviar.");
  stubApi({ ...api, "POST /movements": () => fail(401) });
  resumeAt(new Date());
  await title("Inicia sesión");
}

/** Entra esa persona. Devuelve lo que se registra desde ahí. */
async function enterAs(email: string) {
  const recorded: unknown[] = [];
  stubApi({
    ...API,
    "/session": () => ({ user: { name: "Prueba", email } }),
    "POST /auth/sign-in/email": () => ({}),
    "POST /movements": (_query, body) => {
      recorded.push(body);
      return { movement: body };
    },
  });
  await signIn(email);
  await title("¿Qué registras?");
  return recorded;
}

beforeEach(() => void stubApi(API));

test("la segunda vez se ve sin esperar a la API", async () => {
  await openOnce();
  stubApi({ ...NOTHING_ARRIVES, "/session": never });

  openApp("/registrar");

  expect(await screen.findByText("Celular")).toBeTruthy();
  expect(screen.getByText("Nómina")).toBeTruthy();
});

test("en el teléfono no queda ningún saldo ni el correo", async () => {
  await openOnce();

  const text = saved();

  expect(text).toContain("Celular");
  expect(text).not.toContain("987654");
  expect(text).not.toContain(USER.email);
});

test("si la sesión ya no vale, pide iniciarla y borra lo guardado", async () => {
  await openOnce();
  stubApi({ ...API, "/session": () => fail(401), "/templates": () => fail(401) });

  openApp("/registrar");

  expect(await title("Inicia sesión")).toBeTruthy();
  expect(saved()).toBe("");
});

test("se borra al cerrar sesión", async () => {
  await openOnce();
  stubApi({ ...API, "POST /auth/sign-out": () => undefined });
  openApp("/cuentas/ajustes");

  await tap("Cerrar sesión");

  expect(await title("Inicia sesión")).toBeTruthy();
  expect(saved()).toBe("");
});

test("si la sesión vence, se borra lo guardado menos lo que está por enviarse", async () => {
  await expireWithUnsent();

  expect(saved()).toBe("");
  expect(phone()).toContain("Celular");
  expect(phone()).not.toContain(USER.email);
});

test("al pedir la sesión dice que hay algo por enviar, sin decir qué", async () => {
  await expireWithUnsent();

  expect(await screen.findByText(/^Hay 1 registro por enviar en este teléfono\./)).toBeTruthy();
  expect(screen.queryByText(/Celular/)).toBeNull();
});

test("si entra la misma persona, lo que faltaba se envía", async () => {
  await expireWithUnsent();

  const recorded = await enterAs(USER.email);

  await waitFor(() => expect(recorded).toEqual([expect.objectContaining({ name: "Celular" })]));
});

test("si entra otra persona, se borra y no se envía", async () => {
  await expireWithUnsent();

  const recorded = await enterAs("otra@example.com");

  await waitFor(() => expect(phone()).not.toContain("outbox:"));
  expect(screen.queryByText(/por enviar/)).toBeNull();
  expect(recorded).toEqual([]);
});

test("si la sesión vence, un alta de otra pantalla que no llegó también se borra", async () => {
  localStorage.setItem("unsaved", "[]");
  stubApi({ ...API, "/session": () => fail(401) });

  openApp("/registrar");

  expect(await title("Inicia sesión")).toBeTruthy();
  expect(localStorage.getItem("unsaved")).toBeNull();
});

test.each([
  ["no es JSON", () => "{"],
  ["es de otra versión", (text: string) => text.replace('"version":1', '"version":0')],
  ["le falta un campo", (text: string) => text.replace('"pinned":false,', "")],
  ["un campo cambió de tipo", (text: string) => text.replace('"cents":30000', '"cents":"300"')],
])("un dato guardado que %s no se enseña, y la app abre igual", async (_case, damage) => {
  await openOnce();
  damageSaved(damage);
  const answer = held({ templates: [buildTemplate({ name: "Internet" })] });
  stubApi({ ...API, "/templates": answer.respond });

  openApp("/registrar");
  await title("¿Qué registras?");
  const meanwhile = screen.queryByText("Celular");
  await answer.release();

  expect(meanwhile).toBeNull();
  expect(await screen.findByText("Internet")).toBeTruthy();
});
