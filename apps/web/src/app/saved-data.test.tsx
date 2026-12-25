import { screen, waitFor } from "@testing-library/react";
import { createMovementSchema } from "contract";
import { afterEach, beforeEach, expect, onTestFinished, test, vi } from "vite-plus/test";
import { buildAccount } from "@/features/accounts/test/account.factory";
import { signIn } from "@/features/auth/test/login-form";
import { signOut } from "@/features/auth/test/sign-out";
import { buildCategory } from "@/features/categories/test/category.factory";
import { passkeyBrowser, removePasskeyBrowser } from "@/features/passkeys/test/passkey-browser";
import { PHOTO, photoApi, photoIn, photoSrc } from "@/features/profile/test/photo";
import { buildTemplate } from "@/features/templates/test/template.factory";
import { resumeAt, tap, tapInSheet, title } from "@/test/actions";
import { openApp } from "@/test/open-app";
import { USER, signedInApi } from "@/test/signed-in-api";
import { fail, type Handler, held, offline, stubApi } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import { SAVED_DATA_KEY } from "./saved-data.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

const TEMPLATES = { "/templates": () => ({ templates: [buildTemplate({ name: "Celular" })] }) };
const API: Record<string, Handler> = {
  ...signedInApi({
    accounts: () => [buildAccount({ id: testId(101), name: "Nómina", balanceCents: 987_654 })],
    categories: () => [buildCategory({ id: testId(201), name: "Servicios" })],
  }),
  ...TEMPLATES,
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

/** El Celular se queda por enviar y la sesión vence. `handlers` es lo que responde la API al registrarlo. */
async function expireWithUnsent(handlers: Record<string, Handler> = {}, login = "Inicia sesión") {
  stubApi({ ...API, "POST /movements": offline, ...handlers });
  openApp("/registrar");
  await tap(/^Celular/);
  await screen.findByText(/quedó en el teléfono/);
  const expired = () => fail(401);
  stubApi({ ...API, "/templates": expired, "/session": expired, "POST /movements": expired });
  resumeAt(new Date());
  await title(login);
}

/** La primera vez que se abre esta versión no hay red: no se sabe de quién es lo que se registra. */
async function expireOwnerless() {
  await openOnce();
  localStorage.removeItem("outbox-owner");
  await expireWithUnsent({ "/session": offline });
}

/** Entra esa persona. Devuelve lo que se registra desde ahí. */
async function enterAs(email: string) {
  const recorded: unknown[] = [];
  stubApi({
    ...API,
    "/session": () => ({ user: { name: "Prueba", email } }),
    "POST /auth/sign-in/email": () => ({}),
    "POST /movements": (_query, body) => {
      recorded.push(createMovementSchema.parse(body));
      return { movement: body };
    },
  });
  await signIn(email);
  await title("¿Qué registras?");
  return recorded;
}

beforeEach(() => void stubApi(API));
afterEach(() => void vi.restoreAllMocks());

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

const tab = () => screen.findByRole("link", { name: "Tú" });
/** Lo que ya no se puede pedir: solo queda lo del teléfono. */
const NO_NETWORK = Object.fromEntries(Object.keys(API).map((path) => [path, offline]));
/** Abre la app una vez, con foto y con conexión, y la cierra. */
async function openOnceWithPhoto() {
  stubApi({ ...API, "/profile/photo": photoApi(PHOTO).answers.read });
  const { unmount } = openApp("/registrar");
  await waitFor(() => {
    if (!saved().includes(photoSrc(PHOTO))) throw new Error("Todavía no guarda la foto");
  });
  unmount();
}

test("la segunda vez, sin red, la pestaña ya trae la foto y Preferencias el nombre", async () => {
  await openOnceWithPhoto();
  stubApi({ ...NO_NETWORK, "/assistants": offline, "/passkeys": offline });

  const router = openApp("/registrar");
  const photo = photoIn(await tab())?.src;
  await router.navigate("/cuentas/ajustes");

  expect(photo).toBe(photoSrc(PHOTO));
  expect(await screen.findByText(USER.name)).toBeTruthy();
});

test("la segunda vez, sin foto, la pestaña ya trae las iniciales", async () => {
  await openOnce();
  stubApi({ ...NOTHING_ARRIVES, "/session": never, "/profile/photo": never });

  openApp("/registrar");

  expect((await tab()).textContent).toBe("PTú");
});

test("la foto que se quita en Preferencias se quita también del teléfono", async () => {
  await openOnceWithPhoto();
  stubApi({ ...API, ...photoApi(PHOTO).handlers, ...TEMPLATES });
  openApp("/cuentas/ajustes");
  await tap("Editar foto");
  await tapInSheet("Foto de perfil", "Quitar foto");

  await tapInSheet("¿Quitar la foto?", "Quitar foto");

  await waitFor(() => expect(saved()).not.toContain("data:image"));
  expect(saved()).toContain("Celular");
});

test("al cerrar sesión se borran el nombre y la foto", async () => {
  await openOnceWithPhoto();
  stubApi({ ...API, ...photoApi(PHOTO).handlers, "POST /auth/sign-out": () => undefined });
  openApp("/cuentas/ajustes");

  await signOut();

  await title("Inicia sesión");
  expect(phone()).not.toContain("data:image");
  expect(phone()).not.toContain(USER.name);
});

test("si la foto no cabe en el teléfono, lo demás se guarda igual", async () => {
  const write = localStorage.setItem.bind(localStorage);
  vi.spyOn(Storage.prototype, "setItem").mockImplementation((key, value) => {
    if (value.includes("data:image")) throw new DOMException("Lleno", "QuotaExceededError");
    write(key, value);
  });
  stubApi({ ...API, "/profile/photo": photoApi(PHOTO).answers.read });

  openApp("/registrar");
  await waitFor(async () => expect(photoIn(await tab())?.src).toBe(photoSrc(PHOTO)));

  await waitFor(() => expect(saved()).toContain("Celular"));
  expect(saved()).not.toContain("data:image");
});

test.each([
  ["no es una imagen", '"photo":"https://example.com/foto.jpg"'],
  ["no es texto", '"photo":7'],
])("una foto guardada que %s no se enseña, pero lo demás sí", async (_case, damaged) => {
  await openOnceWithPhoto();
  damageSaved((text) => text.replace(/"photo":"[^"]*"/, damaged));
  stubApi({ ...NOTHING_ARRIVES, "/session": never, "/profile/photo": never });

  openApp("/registrar");

  expect(await screen.findByText("Celular")).toBeTruthy();
  expect(photoIn(await tab())).toBeNull();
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

  await signOut();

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

  expect(
    await screen.findByText(/^Hay 1 movimiento por enviar .+ se va a enviar solo\./),
  ).toBeTruthy();
  expect(screen.queryByText(/Celular/)).toBeNull();
});

test("en la portada, si el navegador admite passkeys, también lo dice", async () => {
  passkeyBrowser();
  onTestFinished(removePasskeyBrowser);

  await expireWithUnsent({}, "Finanzas");

  expect(await screen.findByText(/^Hay 1 movimiento por enviar/)).toBeTruthy();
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

test("si no se sabe de quién es lo que falta por enviar, al pedir la sesión dice que se borra", async () => {
  await expireOwnerless();

  expect(
    await screen.findByText(/^Hay 1 movimiento por enviar .+ se borra al entrar\.$/),
  ).toBeTruthy();
  expect(screen.queryByText(/se va a enviar/)).toBeNull();
});

test("si no se sabe de quién es, al entrar cualquiera se borra y no se envía", async () => {
  await expireOwnerless();

  const recorded = await enterAs(USER.email);

  await waitFor(() => expect(phone()).not.toContain("outbox:"));
  expect(screen.queryByText(/por enviar/)).toBeNull();
  expect(recorded).toEqual([]);
});

test("al entrar otra persona se borra también lo que quedó dañado", async () => {
  await expireWithUnsent();
  localStorage.setItem("outbox:dañado", "{");

  await enterAs("otra@example.com");

  await waitFor(() => expect(phone()).not.toContain("outbox:"));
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
  ["es de otra versión", (text: string) => text.replace('"version":2', '"version":0')],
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
