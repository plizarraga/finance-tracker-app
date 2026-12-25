import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { ASSISTANTS_PATH } from "@/features/assistants/assistant-paths";
import { assistantApi, CLAUDE } from "@/features/assistants/test/assistant-api";
import { buildAssistant } from "@/features/assistants/test/assistant.factory";
import { passkeyApi } from "@/features/passkeys/test/passkey-api";
import { buildPasskey } from "@/features/passkeys/test/passkey.factory";
import { NOON } from "@/features/templates/test/december-templates";
import { openRegister } from "@/features/templates/test/register-page";
import { link, tap, tapInSheet, title } from "@/test/actions";
import { openApp } from "@/test/open-app";
import { fail, held } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import { SETTINGS_PATH } from "./settings-path.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOON }));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const QUESTION = "¿Cerrar sesión?";

/** Preferencias, con un Café que el servidor todavía no recibe. */
async function openWithUnsent() {
  const api = openRegister();
  api.answerNext("record", () => fail(503, "No disponible."));
  await tap(/^Café/);
  await screen.findByText("1 por enviar.");
  await api.router.navigate("/cuentas/ajustes");
  return api;
}

/** Las filas de la pantalla, sin las pestañas. */
const rows = async () =>
  within(await screen.findByRole("list"))
    .getAllByRole("link")
    .map((row) => row.textContent);
const revoked = (n: number) => buildAssistant({ id: testId(n), name: `Bot ${n}`, revokedAt: 1 });
/** Sigue conectado: con un token nuevo vuelve a entrar. */
const expired = (n: number) =>
  buildAssistant({ id: testId(n), name: `Bot ${n}`, expiresInDays: 90, expiresAt: 1 });

test("arriba dice de quién es la sesión y abajo están las filas en orden", async () => {
  assistantApi({ assistants: [] });
  openApp(SETTINGS_PATH);

  expect(await screen.findByText("Prueba")).toBeTruthy();
  expect(await rows()).toEqual([
    "AparienciaConfiguración del sistema ",
    "Cuentas y categorías ",
    "Notificaciones ",
    "Asistentes ",
    "Passkeys ",
  ]);
});

test.each([
  ["1 conectado", [CLAUDE, revoked(2)]],
  ["2 conectados", [expired(2), CLAUDE, revoked(3)]],
])("Asistentes dice que hay %s", async (count, assistants) => {
  assistantApi({ assistants });
  openApp(SETTINGS_PATH);

  expect(await link(`Asistentes ${count}`)).toBeTruthy();
});

test("sin ninguno conectado, Asistentes va sin número", async () => {
  const { requests } = assistantApi({ assistants: [revoked(2)] });
  openApp(SETTINGS_PATH);
  await waitFor(() => expect(requests).toContain("/assistants"));

  const row = await link(/^Asistentes/);

  expect(row.textContent?.trim()).toBe("Asistentes");
});

test.each([
  ["no llega", held().respond],
  ["falla", () => fail(404)],
])("si la lista de asistentes %s, la fila funciona sin número ni error", async (_case, list) => {
  const { answers, requests } = assistantApi({ assistants: [CLAUDE] });
  answers.list = list;
  const router = openApp(SETTINGS_PATH);
  await waitFor(() => expect(requests).toContain("/assistants"));

  const row = await link("Asistentes");
  const alert = screen.queryByRole("alert");
  row.click();

  expect(alert).toBeNull();
  await waitFor(() => expect(router.state.location.pathname).toBe(ASSISTANTS_PATH));
});

test("sin nada por enviar también pregunta, y «Cancelar» deja la sesión abierta", async () => {
  const { requests } = assistantApi();
  openApp(SETTINGS_PATH);
  await tap("Cerrar sesión");
  const sheet = await screen.findByRole("dialog", { name: QUESTION });
  const asked = sheet.textContent;

  await tapInSheet(QUESTION, "Cancelar");

  expect(asked).toContain("Para volver a entrar vas a necesitar tu correo y tu contraseña.");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(requests).not.toContain("POST /auth/sign-out");
});

/** Lo que dice la hoja de cerrar sesión, ya con lo que se sepa de sus passkeys. */
async function askToSignOut({ requests }: ReturnType<typeof passkeyApi>) {
  openApp(SETTINGS_PATH);
  await waitFor(() => expect(requests).toContain("/passkeys"));
  await tap("Cerrar sesión");
  return screen.findByRole("dialog", { name: QUESTION });
}

test("con una passkey, dice que es lo que hace falta para volver a entrar", async () => {
  const sheet = await askToSignOut(passkeyApi([buildPasskey({ id: testId(1) })]));

  await waitFor(() =>
    expect(sheet.textContent).toContain("Para volver a entrar vas a necesitar una passkey."),
  );
});

test("sin passkeys, pide el correo y la contraseña", async () => {
  const sheet = await askToSignOut(passkeyApi([]));

  await waitFor(() =>
    expect(sheet.textContent).toContain(
      "Para volver a entrar vas a necesitar tu correo y tu contraseña.",
    ),
  );
});

test.each([
  ["no llega", held().respond],
  ["falla", () => fail(404)],
])("si la lista de passkeys %s, dice lo que vale en los dos casos", async (_case, list) => {
  const api = passkeyApi([buildPasskey({ id: testId(1) })]);
  api.answers.list = list;

  const sheet = await askToSignOut(api);

  expect(sheet.textContent).toContain(
    "Para volver a entrar vas a necesitar una passkey o, si no tienes, tu correo y tu contraseña.",
  );
});

test("con algo por enviar, cerrar sesión avisa antes que se pierde", async () => {
  const { requests } = await openWithUnsent();

  await tap("Cerrar sesión");

  const sheet = await screen.findByRole("dialog", { name: QUESTION });
  expect(sheet.textContent).toContain("1 está por enviarse y se va a perder");
  expect(requests).not.toContain("POST /auth/sign-out");
});

test("«Cancelar» deja la sesión abierta y lo que falta por enviar", async () => {
  const { requests } = await openWithUnsent();
  await tap("Cerrar sesión");

  await tapInSheet(QUESTION, "Cancelar");

  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(requests).not.toContain("POST /auth/sign-out");
  expect(JSON.stringify(localStorage)).toContain("outbox:");
});

test("al confirmar cierra la sesión y no queda nada en el teléfono", async () => {
  await openWithUnsent();
  await tap("Cerrar sesión");

  await tapInSheet(QUESTION, "Cerrar sesión y perderlo");

  expect(await title("Inicia sesión")).toBeTruthy();
  expect(JSON.stringify(localStorage)).not.toContain("outbox");
});

test("sin red no se cierra la sesión ni se pierde nada", async () => {
  const { disconnect } = await openWithUnsent();
  disconnect();
  await tap("Cerrar sesión");

  await tapInSheet(QUESTION, "Cerrar sesión y perderlo");

  expect((await screen.findByRole("alert")).textContent).toContain("No hay conexión");
  expect(JSON.stringify(localStorage)).toContain("outbox:");
});

/** Como si la web se hubiera construido al desplegar con esos datos. */
function openRelease(environment?: string, commit?: string, version?: string) {
  vi.stubEnv("VITE_APP_ENVIRONMENT", environment);
  vi.stubEnv("VITE_APP_COMMIT", commit);
  vi.stubEnv("VITE_APP_VERSION", version);
  assistantApi();
  openApp(SETTINGS_PATH);
}

test.each([
  ["Producción · v1.0.0 · cd71ee4", "production", "cd71ee4", "v1.0.0"],
  ["Staging · v1.0.0 · cd71ee4", "staging", "cd71ee4", "v1.0.0"],
  ["Staging · v1.0.0 · cd71ee4", "staging", "cd71ee4", "v1.0.0+3"],
  ["Staging · cd71ee4", "staging", "cd71ee4", undefined],
  ["Local", undefined, undefined, undefined],
])("al pie dice «%s»", async (line, environment, commit, version) => {
  openRelease(environment, commit, version);

  expect(await screen.findByText(line)).toBeTruthy();
});
