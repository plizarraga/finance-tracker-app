import { act, configure, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import {
  cancel,
  passkeyBrowser,
  removePasskeyBrowser,
} from "@/features/passkeys/test/passkey-browser";
import { alerts, button, tap, tapTwice, title } from "@/test/actions";
import { field, fill, valueOf } from "@/test/fields";
import { openApp } from "@/test/open-app";
import { USER } from "@/test/signed-in-api";
import { fail, held, offline } from "@/test/stub-api";
import { fillCredentials, signIn } from "../test/login-form.ts";
import { sessionApi } from "../test/session-api.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

let browser: ReturnType<typeof passkeyBrowser>;
beforeEach(() => void (browser = passkeyBrowser()));
afterEach(removePasskeyBrowser);

const WITH_PASSKEY = "Entrar con passkey";
const WITH_PASSWORD = "Entrar con contraseña";
const PASSKEY_REQUIRED = "Ahora entras con passkey.";
const NOT_USED = "No se usó la passkey. Vuelve a intentar.";

/** Se abre en la portada y de ahí se pasa a la contraseña. */
async function openPassword(...history: string[]) {
  const router = openApp(...history);
  await tap(WITH_PASSWORD);
  await title("Entra con tu contraseña");
  return router;
}
/** Da tiempo a una navegación de más, que no debe llegar. */
const settled = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));
const isDisabled = async (name: string) => (await button(name)).disabled;

test("sin sesión abre en la portada, sin pedir la contraseña", async () => {
  sessionApi();
  openApp("/cuentas");

  expect(await title("Finanzas")).toBeTruthy();
  expect(await button(WITH_PASSKEY)).toBeTruthy();
  expect(screen.queryByLabelText("Correo")).toBeNull();
  expect(screen.queryByRole("img")).toBeNull();
});

test("al pasar a la contraseña el foco queda en el correo", async () => {
  sessionApi();
  await openPassword("/login");

  expect(document.activeElement).toBe(await field("Correo"));
});

test("con la contraseña también vuelve a la pantalla que se quería abrir", async () => {
  sessionApi();
  await openPassword("/cuentas");

  await signIn();

  expect(await title("Cuentas")).toBeTruthy();
});

test("después de entrar con la contraseña, Atrás no regresa a la portada", async () => {
  sessionApi();
  const router = await openPassword("/mes", "/cuentas");
  await signIn();
  await title("Cuentas");

  await act(() => router.navigate(-1));

  await waitFor(() => expect(router.state.location.pathname).toBe("/mes"));
});

test("Atrás regresa de la contraseña a la portada, sin perder a dónde se iba", async () => {
  sessionApi();
  const router = await openPassword("/cuentas");

  await act(() => router.navigate(-1));
  expect(await title("Finanzas")).toBe(document.activeElement);
  await tap(WITH_PASSKEY);

  expect(await title("Cuentas")).toBeTruthy();
});

test("dos toques en «Entrar con contraseña» agregan una sola entrada al historial", async () => {
  sessionApi();
  const router = openApp("/login");
  await tapTwice(WITH_PASSWORD);
  await title("Entra con tu contraseña");

  await act(() => router.navigate(-1));

  expect(await title("Finanzas")).toBeTruthy();
});

test("el correo se conserva al ir y volver", async () => {
  sessionApi();
  const router = await openPassword("/login");
  await fill("Correo", USER.email);

  await act(() => router.navigate(-1));
  await tap(WITH_PASSWORD);

  expect(await valueOf("Correo")).toBe(USER.email);
});

test("mientras entra lo dice, y ninguno de los dos botones se puede tocar", async () => {
  const { session } = sessionApi();
  const { respond, release } = held();
  session.signInWithPasskey = respond;
  openApp("/login");

  await tap(WITH_PASSKEY);

  expect(await isDisabled("Entrando…")).toBe(true);
  expect(await isDisabled(WITH_PASSWORD)).toBe(true);
  await release();
  expect(await title("¿Qué registras?")).toBeTruthy();
});

test("desde la contraseña, «Entrar con passkey» vuelve a la portada y la pide ahí", async () => {
  const { session, passkeySignIns } = sessionApi();
  const { respond, release } = held();
  session.signInWithPasskey = respond;
  await openPassword("/cuentas");

  await tapTwice(WITH_PASSKEY);

  expect(await title("Finanzas")).toBeTruthy();
  expect(await isDisabled("Entrando…")).toBe(true);
  await release();
  expect(await title("Cuentas")).toBeTruthy();
  expect(passkeySignIns()).toHaveLength(1);
});

test("si la passkey pedida desde la contraseña falla, el error está en la portada", async () => {
  browser.get = cancel;
  sessionApi();
  await openPassword("/login");

  await tap(WITH_PASSKEY);

  await waitFor(() => expect(alerts()).toEqual([NOT_USED]));
  expect(await title("Finanzas")).toBeTruthy();
});

test("con una passkey entra y vuelve a la pantalla que se quería abrir", async () => {
  sessionApi();
  openApp("/cuentas");

  await tap(WITH_PASSKEY);

  expect(await title("Cuentas")).toBeTruthy();
});

test("dos toques entran una sola vez", async () => {
  const { passkeySignIns } = sessionApi();
  openApp("/login");

  await tapTwice(WITH_PASSKEY);

  expect(await title("¿Qué registras?")).toBeTruthy();
  expect(passkeySignIns()).toHaveLength(1);
});

test("si se cancela lo dice, y se puede entrar con la contraseña", async () => {
  browser.get = cancel;
  const { passkeySignIns } = sessionApi();
  openApp("/login");

  await tap(WITH_PASSKEY);
  await waitFor(() => expect(alerts()).toEqual([NOT_USED]));
  expect(passkeySignIns()).toEqual([]);
  await tap(WITH_PASSWORD);
  await signIn();

  expect(await title("¿Qué registras?")).toBeTruthy();
});

test.each([
  ["no la acepta", 401, "passkey_rejected", NOT_USED],
  ["pide esperar", 429, "too_many_requests", "Demasiados intentos. Espera un momento."],
])("si el servidor %s, lo dice", async (_case, status, code, message) => {
  const { session } = sessionApi();
  session.signInWithPasskey = () => fail(status, message, code);
  openApp("/login");

  await tap(WITH_PASSKEY);

  await waitFor(() => expect(alerts()).toEqual([message]));
});

test("sin conexión lo dice, en vez de culpar a la passkey", async () => {
  const { session } = sessionApi();
  openApp("/login");
  await button(WITH_PASSKEY);
  session.isOnline = false;

  await tap(WITH_PASSKEY);

  await waitFor(() => expect(alerts()).toEqual([expect.stringContaining("No hay conexión")]));
});

test("al pasar a la contraseña se quita el error de la passkey, y no regresa", async () => {
  browser.get = cancel;
  sessionApi();
  const router = openApp("/login");
  await tap(WITH_PASSKEY);
  await waitFor(() => expect(alerts()).toEqual([NOT_USED]));

  await tap(WITH_PASSWORD);
  await title("Entra con tu contraseña");
  expect(alerts()).toEqual([]);
  await act(() => router.navigate(-1));

  await title("Finanzas");
  expect(alerts()).toEqual([]);
});

test("al regresar a la portada se quita el error de la contraseña", async () => {
  const { session } = sessionApi();
  session.signIn = () => fail(401, "Los datos no son correctos.", "invalid_credentials");
  const router = await openPassword("/login");
  await signIn();
  await waitFor(() => expect(alerts()).toEqual(["Los datos no son correctos."]));

  await act(() => router.navigate(-1));

  await title("Finanzas");
  expect(alerts()).toEqual([]);
});

test("si la cuenta ya pide passkey, la contraseña regresa a la portada, lo dice y ahí se entra", async () => {
  const { session } = sessionApi();
  session.signIn = () => fail(403, PASSKEY_REQUIRED, "passkey_required");
  await openPassword("/cuentas");

  await signIn();

  expect(await title("Finanzas")).toBe(document.activeElement);
  await waitFor(() => expect(alerts()).toEqual([PASSKEY_REQUIRED]));
  await tap(WITH_PASSKEY);
  expect(await title("Cuentas")).toBeTruthy();
});

test("tras ese rechazo queda el correo, y la contraseña y el error se borran", async () => {
  const { session } = sessionApi();
  session.signIn = () => fail(403, PASSKEY_REQUIRED, "passkey_required");
  await openPassword("/login");
  await signIn();
  await title("Finanzas");

  await tap(WITH_PASSWORD);

  expect(await valueOf("Correo")).toBe(USER.email);
  expect(await valueOf("Contraseña")).toBe("");
  expect(alerts()).toEqual([]);
});

test("si el rechazo llega cuando ya se regresó a la portada, se queda ahí", async () => {
  const { session } = sessionApi();
  const { respond, release } = held(fail(403, PASSKEY_REQUIRED, "passkey_required"));
  session.signIn = respond;
  const router = await openPassword("/registrar", "/login");
  await fillCredentials();
  await tap("Entrar");
  await act(() => router.navigate(-1));
  await title("Finanzas");

  await release();

  await waitFor(() => expect(alerts()).toEqual([PASSKEY_REQUIRED]));
  expect(await title("Finanzas")).toBeTruthy();
  expect(router.state.location.pathname).toBe("/login");
});

describe("un error que llega después de cambiar de vista", () => {
  const WRONG = "Los datos no son correctos.";

  test.each([
    ["datos equivocados", () => fail(401, WRONG, "invalid_credentials"), WRONG],
    ["sin conexión", offline, expect.stringContaining("No hay conexión")],
  ])("el de la contraseña se dice en la portada: %s", async (_case, answer, message) => {
    const { session } = sessionApi();
    const { respond, release } = held();
    session.signIn = async () => {
      await respond();
      return answer();
    };
    const router = await openPassword("/registrar", "/login");
    await signIn();
    await act(() => router.navigate(-1));
    await title("Finanzas");

    await release();

    await waitFor(() => expect(alerts()).toEqual([message]));
    await tap(WITH_PASSWORD);
    await title("Entra con tu contraseña");
    expect(alerts()).toEqual([]);
  });

  test("el de la passkey se dice en la contraseña", async () => {
    const { session } = sessionApi();
    const { respond, release } = held(fail(401, NOT_USED, "passkey_rejected"));
    session.signInWithPasskey = respond;
    const router = await openPassword("/login");
    await tap(WITH_PASSKEY);
    await title("Finanzas");
    await act(() => router.navigate(1));
    await title("Entra con tu contraseña");

    await release();

    await waitFor(() => expect(alerts()).toEqual([NOT_USED]));
    await act(() => router.navigate(-1));
    await title("Finanzas");
    expect(alerts()).toEqual([]);
  });
});

test("si el rechazo llega cuando ya se salió del inicio de sesión, no mueve el historial", async () => {
  const { session } = sessionApi();
  const { respond, release } = held(fail(403, PASSKEY_REQUIRED, "passkey_required"));
  session.signIn = respond;
  const router = await openPassword("/mes", "/registrar", "/login?next=/cuentas");
  await signIn();
  await act(() => router.navigate(-2));
  await title("Finanzas");
  const { key } = router.state.location;

  await release();
  await settled();

  expect(router.state.location).toMatchObject({ key, search: "?next=%2Fregistrar" });
});

test("con la sesión abierta, Adelante hacia la contraseña no saca de la pantalla", async () => {
  // Como en desarrollo: los efectos corren dos veces al montar.
  configure({ reactStrictMode: true });
  try {
    sessionApi();
    const router = await openPassword("/mes", "/cuentas");
    await signIn();
    await title("Cuentas");

    await act(() => router.navigate(1));
    await settled();

    expect(await title("Cuentas")).toBeTruthy();
    expect(router.state.location.pathname).toBe("/cuentas");
  } finally {
    configure({ reactStrictMode: false });
  }
});

test("si además el navegador no las admite, dice que se abra en otro y borra la contraseña", async () => {
  removePasskeyBrowser();
  const { session } = sessionApi();
  session.signIn = () => fail(403, PASSKEY_REQUIRED, "passkey_required");
  openApp("/login");

  await signIn();

  await waitFor(() =>
    expect(alerts()).toEqual([
      "Ahora entras con passkey y este navegador no puede usarlas. Abre la app en otro.",
    ]),
  );
  expect(await valueOf("Correo")).toBe(USER.email);
  expect(await valueOf("Contraseña")).toBe("");
});

test("si el navegador no las admite, solo está la contraseña", async () => {
  removePasskeyBrowser();
  sessionApi();
  openApp("/login");

  expect(await title("Inicia sesión")).toBeTruthy();
  expect(await button("Entrar")).toBeTruthy();
  expect(screen.queryByText(/passkey/)).toBeNull();
});
