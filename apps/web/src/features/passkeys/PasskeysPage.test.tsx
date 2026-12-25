import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { SETTINGS_PATH } from "@/features/settings/settings-path";
import { alerts, button, follow, link, tap, tapInSheet, tapTwice, title } from "@/test/actions";
import { openApp } from "@/test/open-app";
import { fail, held, offline } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import { PASSKEYS_PATH } from "./passkeys-path.ts";
import { passkeyApi } from "./test/passkey-api.ts";
import { cancel, openFrom, passkeyBrowser, removePasskeyBrowser } from "./test/passkey-browser.ts";
import { buildPasskey } from "./test/passkey.factory.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

let browser: ReturnType<typeof passkeyBrowser>;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 24, 12) });
  browser = passkeyBrowser();
});
afterEach(() => {
  vi.useRealTimers();
  removePasskeyBrowser();
});

const APPLE = buildPasskey({ id: testId(1) });
const ONE_PASSWORD = buildPasskey({
  id: testId(2),
  provider: "1Password",
  device: "Mac",
  createdAt: new Date(2026, 11, 24, 9).getTime(),
});
const UNKNOWN = buildPasskey({ id: testId(3), provider: null, device: null });
const SIGN_IN_AGAIN = "Vuelve a entrar para crear una passkey";
const NOT_CREATED = "No se creó la passkey. Vuelve a intentar.";

const rows = async () =>
  within(await screen.findByRole("list"))
    .getAllByRole("listitem")
    .map((row) => row.textContent);
const notRecent = () => fail(403, "Vuelve a entrar para crear una passkey.", "session_not_fresh");

test("se entra desde Tú, que dice cuántas hay", async () => {
  passkeyApi([APPLE, ONE_PASSWORD]);
  openApp(SETTINGS_PATH);
  expect(await link("Passkeys 2 creadas")).toBeTruthy();

  await follow(/^Passkeys/);

  expect(await title("Passkeys")).toBeTruthy();
  expect(document.title).toBe("Passkeys · Finanzas");
});

test("cada una dice dónde está guardada, desde dónde se creó y cuándo", async () => {
  passkeyApi([APPLE, ONE_PASSWORD, UNKNOWN]);
  openApp(PASSKEYS_PATH);

  expect(await rows()).toEqual([
    "Contraseñas de AppleCreada en iPhone · 22 dicEliminar",
    "1PasswordCreada en Mac · HoyEliminar",
    "Passkey22 dicEliminar",
  ]);
});

test("con una ya creada, dice que la contraseña sola ya no abre la app", async () => {
  passkeyApi([APPLE]);
  openApp(PASSKEYS_PATH);

  expect(
    await screen.findByText(
      "Entras con Face ID, tu huella o el código de tu dispositivo. Tu contraseña sola ya no abre la app.",
    ),
  ).toBeTruthy();
});

test("con una sola no se ofrece eliminarla, y dice por qué", async () => {
  passkeyApi([APPLE]);
  openApp(PASSKEYS_PATH);

  expect(
    await screen.findByText("Es la única que tienes. Crea otra para poder eliminarla."),
  ).toBeTruthy();
  expect(screen.queryByRole("button", { name: /^Eliminar/ })).toBeNull();
});

test("sin ninguna lo dice, ofrece crearla y avisa qué cambia con la primera", async () => {
  passkeyApi();
  openApp(PASSKEYS_PATH);

  expect(await screen.findByText("Aún no hay passkeys")).toBeTruthy();
  expect(await button("Nueva passkey")).toBeTruthy();
  expect(
    screen.getByText(
      "Con una entras con Face ID, tu huella o el código de tu dispositivo. Al crear la primera, tu contraseña sola deja de abrir la app.",
    ),
  ).toBeTruthy();
});

test("si la lista no carga lo dice, y al reintentar se ve", async () => {
  const { answers } = passkeyApi([APPLE]);
  const { list } = answers;
  answers.list = () => fail(400, "No se pudo.");
  openApp(PASSKEYS_PATH);
  await waitFor(() => expect(alerts()).toHaveLength(1));
  answers.list = list;

  await tap("Reintentar");

  expect(await rows()).toHaveLength(1);
});

test.each([
  ["iPhone", "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)", 5],
  ["iPad", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5],
  ["Mac", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 0],
  ["Android", "Mozilla/5.0 (Linux; Android 16; Pixel 10)", 5],
  ["Windows", "Mozilla/5.0 (Windows NT 10.0; Win64; x64)", 0],
  ["Linux", "Mozilla/5.0 (X11; Linux x86_64)", 0],
  [null, "Otro navegador", 0],
])("al crear una queda en la lista, con el dispositivo: %s", async (device, userAgent, touch) => {
  openFrom(userAgent, touch);
  const { created } = passkeyApi();
  openApp(PASSKEYS_PATH);

  await tap("Nueva passkey");

  expect(await rows()).toHaveLength(1);
  expect(created.map((one) => one.device)).toEqual([device]);
});

test("dos toques en «Nueva passkey» crean una sola", async () => {
  const { created, answers } = passkeyApi();
  const { respond, release } = held();
  answers.create = respond;
  openApp(PASSKEYS_PATH);

  await tapTwice("Nueva passkey");
  await waitFor(() => expect(created).toHaveLength(1));
  expect((await button("Creando…")).disabled).toBe(true);
  await release();

  expect(await button("Nueva passkey")).toBeTruthy();
  expect(created).toHaveLength(1);
});

test("si se cancela al crear lo dice y no manda nada", async () => {
  browser.create = cancel;
  const { created } = passkeyApi();
  openApp(PASSKEYS_PATH);

  await tap("Nueva passkey");

  await waitFor(() => expect(alerts()).toEqual([NOT_CREATED]));
  expect(created).toEqual([]);
});

test("si ese dispositivo ya guarda una, lo dice en vez de pedir otro intento", async () => {
  browser.create = () => Promise.reject(new DOMException("Repetida", "InvalidStateError"));
  passkeyApi([APPLE]);
  openApp(PASSKEYS_PATH);

  await tap("Nueva passkey");

  await waitFor(() => expect(alerts()).toEqual(["Ya tienes una passkey guardada ahí."]));
});

test("sin conexión lo dice, en vez de culpar a la passkey", async () => {
  const { answers } = passkeyApi();
  answers.options = offline;
  openApp(PASSKEYS_PATH);

  await tap("Nueva passkey");

  await waitFor(() => expect(alerts()).toEqual([expect.stringContaining("No hay conexión")]));
});

test("con una sesión vieja pide volver a entrar, y después se regresa aquí", async () => {
  const { answers } = passkeyApi([APPLE]);
  answers.options = notRecent;
  const router = openApp(PASSKEYS_PATH);

  await tap("Nueva passkey");
  const sheet = await screen.findByRole("dialog", { name: SIGN_IN_AGAIN });
  expect(sheet.textContent).toContain(
    "Por seguridad, solo se crean en las primeras 24 horas de tu sesión. Cierra sesión, entra y regresa aquí.",
  );
  expect(alerts()).toEqual([]);
  await tapInSheet(SIGN_IN_AGAIN, "Cerrar sesión");

  expect(await title("Inicia sesión")).toBeTruthy();
  expect(new URLSearchParams(router.state.location.search).get("next")).toBe(PASSKEYS_PATH);
});

test("eliminar pregunta, dice dónde más borrarla y la quita", async () => {
  passkeyApi([APPLE, ONE_PASSWORD]);
  openApp(PASSKEYS_PATH);

  await tap("Eliminar 1Password");
  const sheet = await screen.findByRole("dialog", { name: "¿Eliminar «1Password»?" });
  expect(sheet.textContent).toContain(
    "Ya no vas a poder entrar con ella. En 1Password se borra aparte.",
  );
  await tapInSheet("¿Eliminar «1Password»?", "Eliminar passkey");

  await waitFor(async () =>
    expect(await rows()).toEqual(["Contraseñas de AppleCreada en iPhone · 22 dic"]),
  );
});

test("de una que no se reconoce, dice que se borra en el dispositivo", async () => {
  passkeyApi([APPLE, UNKNOWN]);
  openApp(PASSKEYS_PATH);

  await tap("Eliminar Passkey");

  const sheet = await screen.findByRole("dialog", { name: "¿Eliminar «Passkey»?" });
  expect(sheet.textContent).toContain("En tu dispositivo se borra aparte.");
});

test("si al eliminarla ya era la única, lo dice y la lista se pone al día", async () => {
  const { answers, saved } = passkeyApi([APPLE, ONE_PASSWORD]);
  const message = "Es la única que tienes. Crea otra para poder eliminarla.";
  answers.remove = () => {
    saved.passkeys = [ONE_PASSWORD];
    return fail(422, message, "last_passkey");
  };
  openApp(PASSKEYS_PATH);
  await tap("Eliminar 1Password");

  await tapInSheet("¿Eliminar «1Password»?", "Eliminar passkey");

  await waitFor(async () => expect(await rows()).toHaveLength(1));
  expect(alerts()).toEqual([message]);
});

test("si el navegador no las admite, se ven pero no se ofrece crear otra", async () => {
  removePasskeyBrowser();
  passkeyApi([APPLE]);
  openApp(PASSKEYS_PATH);

  expect(await rows()).toHaveLength(1);
  expect(await screen.findByText("Este navegador no puede crear passkeys.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Nueva passkey" })).toBeNull();
});
