import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import {
  cancel,
  passkeyBrowser,
  removePasskeyBrowser,
} from "@/features/passkeys/test/passkey-browser";
import { alerts, button, tap, tapTwice, title } from "@/test/actions";
import { openApp } from "@/test/open-app";
import { fail } from "@/test/stub-api";
import { signIn } from "../test/login-form.ts";
import { sessionApi } from "../test/session-api.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

let browser: ReturnType<typeof passkeyBrowser>;
beforeEach(() => void (browser = passkeyBrowser()));
afterEach(removePasskeyBrowser);

const WITH_PASSKEY = "Entrar con passkey";
const USE_THE_BUTTON = "Tu cuenta entra con passkey. Usa el botón de arriba.";
const NOT_USED = "No se usó la passkey. Vuelve a intentar.";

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

test("al intentar con la contraseña se quita el error de la passkey", async () => {
  browser.get = cancel;
  const { session } = sessionApi();
  session.signIn = () => fail(401, "Los datos no son correctos.", "invalid_credentials");
  openApp("/login");
  await tap(WITH_PASSKEY);
  await waitFor(() => expect(alerts()).toEqual([NOT_USED]));

  await signIn();

  await waitFor(() => expect(alerts()).toEqual(["Los datos no son correctos."]));
});

test("si la cuenta ya pide passkey, la contraseña lo dice y el botón sigue sirviendo", async () => {
  const { session } = sessionApi();
  session.signIn = () => fail(403, USE_THE_BUTTON, "passkey_required");
  openApp("/login");
  await signIn();
  await waitFor(() => expect(alerts()).toEqual([USE_THE_BUTTON]));

  await tap(WITH_PASSKEY);

  expect(await title("¿Qué registras?")).toBeTruthy();
});

test("si además el navegador no las admite, no manda a un botón que no está", async () => {
  removePasskeyBrowser();
  const { session } = sessionApi();
  session.signIn = () => fail(403, USE_THE_BUTTON, "passkey_required");
  openApp("/login");

  await signIn();

  await waitFor(() =>
    expect(alerts()).toEqual([
      "Tu cuenta entra con passkey y este navegador no puede usarlas. Abre la app en otro.",
    ]),
  );
});

test("si el navegador no las admite, solo está la contraseña", async () => {
  removePasskeyBrowser();
  sessionApi();
  openApp("/login");

  expect(await button("Entrar")).toBeTruthy();
  expect(screen.queryByRole("button", { name: WITH_PASSKEY })).toBeNull();
  expect(screen.queryByText("O con tu contraseña")).toBeNull();
});
