import { screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { alerts, follow, link, resumeAt, tap, tapInSheet, title } from "@/test/actions";
import { errorOf, fill } from "@/test/fields";
import { openApp } from "@/test/open-app";
import { fail, offline } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import { assistantPath, ASSISTANTS_PATH } from "../assistant-paths.ts";
import { assistantApi, CLAUDE } from "../test/assistant-api.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));
afterEach(() => vi.useRealTimers());

const DISCONNECT = "¿Desconectar «Claude»?";
const DELETE = "¿Eliminar «Claude»?";
const REVOKED = { ...CLAUDE, revokedAt: 1 };
const HOUR = 3_600_000;

test("se le cambia el nombre y la lista lo muestra", async () => {
  const { sent } = assistantApi();
  openApp(ASSISTANTS_PATH);
  await follow(/^Claude/);
  await fill("Nombre", "Claude del trabajo");

  await tap("Guardar");

  expect(await title("Asistentes")).toBeTruthy();
  expect(await link(/^Claude del trabajo/)).toBeTruthy();
  expect(sent.edited).toEqual([{ name: "Claude del trabajo" }]);
});

test("sin nombre no se guarda", async () => {
  const { sent } = assistantApi();
  openApp(assistantPath(CLAUDE.id));
  await fill("Nombre", " ");

  await tap("Guardar");

  await waitFor(async () => expect(await errorOf("Nombre")).toBe("Escribe un nombre."));
  expect(sent.edited).toEqual([]);
});

test.each([
  ["Aún no se usa", null],
  ["Hace poco", Date.now() - HOUR / 2],
  ["10 mar 2020", new Date(2020, 2, 10, 12).getTime()],
])("el último uso se lee «%s»", async (text, lastUsedAt) => {
  assistantApi({ assistants: [{ ...CLAUDE, lastUsedAt }] });

  openApp(assistantPath(CLAUDE.id));

  expect(await screen.findByText(text)).toBeTruthy();
});

test("desconectar pregunta antes y dice qué pasa con lo registrado", async () => {
  const { requests } = assistantApi();
  openApp(assistantPath(CLAUDE.id));

  await tap("Desconectar");
  const sheet = await screen.findByRole("dialog", { name: DISCONNECT });

  expect(sheet.textContent).toContain("Lo que registró se queda");
  expect(requests.some((request) => request.endsWith("/revoke"))).toBe(false);
});

test("al desconectarlo pasa a los desconectados", async () => {
  assistantApi();
  openApp(ASSISTANTS_PATH);
  await follow(/^Claude/);
  await tap("Desconectar");

  await tapInSheet(DISCONNECT, "Desconectar");

  expect(await title("Asistentes")).toBeTruthy();
  expect(await screen.findByText("No hay asistentes conectados")).toBeTruthy();
  expect(await link(/^Claude.*Desconectado/)).toBeTruthy();
});

test("si no se pudo desconectar lo dice y sigue ahí", async () => {
  const { answers } = assistantApi();
  answers.revoke = offline;
  openApp(assistantPath(CLAUDE.id));
  await tap("Desconectar");

  await tapInSheet(DISCONNECT, "Desconectar");

  await waitFor(() =>
    expect(alerts()).toEqual(["No hay conexión. Revisa tu internet y vuelve a intentar."]),
  );
  expect(await title("Claude")).toBeTruthy();
});

test("si se desconectó en otra pestaña, al guardar lo explica y deja ver lo que hizo", async () => {
  const { answers, saved } = assistantApi();
  openApp(assistantPath(CLAUDE.id));
  await fill("Nombre", "Otro");
  saved.assistants = [{ ...CLAUDE, revokedAt: 1 }];
  answers.edit = () =>
    fail(422, "Ya está desconectado; para volver a usarlo, conecta otro.", "assistant_revoked");

  await tap("Guardar");

  expect(await screen.findByText("Este asistente ya está desconectado")).toBeTruthy();
  expect(screen.queryByLabelText("Nombre")).toBeNull();
  expect(await link("Lo que ha hecho")).toBeTruthy();
});

test.each([
  ["No caduca", null],
  ["Caduca en 7 días", new Date(2026, 2, 17, 9).getTime()],
  ["Caducó ayer", new Date(2026, 2, 9, 9).getTime()],
])("del token dice «%s» y ofrece cambiarlo", async (text, expiresAt) => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 2, 10, 12) });
  assistantApi({ assistants: [{ ...CLAUDE, expiresAt }] });

  openApp(assistantPath(CLAUDE.id));

  expect(await screen.findByText(text)).toBeTruthy();
  expect(await link("Cambiar token")).toBeTruthy();
});

test("si caduca con la pantalla abierta, lo dice sin recargar", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 2, 10, 12) });
  const expiresAt = new Date(2026, 2, 10, 13).getTime();
  assistantApi({ assistants: [{ ...CLAUDE, expiresAt }] });
  openApp(assistantPath(CLAUDE.id));
  await screen.findByText("Caduca hoy");

  resumeAt(new Date(2026, 2, 10, 13));

  expect(await screen.findByText("Caducó hoy")).toBeTruthy();
});

test("eliminar uno desconectado pregunta antes y dice qué se conserva", async () => {
  const { requests } = assistantApi({ assistants: [REVOKED] });
  openApp(assistantPath(CLAUDE.id));

  await tap("Eliminar");
  const sheet = await screen.findByRole("dialog", { name: DELETE });

  expect(sheet.textContent).toContain("No se puede recuperar");
  expect(sheet.textContent).toContain("Lo que registró se queda con su nombre");
  expect(requests.some((request) => request.startsWith("DELETE"))).toBe(false);
});

test("al eliminarlo sale de la lista", async () => {
  assistantApi({ assistants: [REVOKED] });
  openApp(ASSISTANTS_PATH);
  await follow(/^Claude/);
  await tap("Eliminar");

  await tapInSheet(DELETE, "Eliminar");

  expect(await title("Asistentes")).toBeTruthy();
  await waitFor(() => expect(screen.queryByText("Claude")).toBeNull());
});

test("si no se pudo eliminar lo dice y sigue ahí", async () => {
  const { answers } = assistantApi({ assistants: [REVOKED] });
  answers.remove = offline;
  openApp(assistantPath(CLAUDE.id));
  await tap("Eliminar");

  await tapInSheet(DELETE, "Eliminar");

  await waitFor(() =>
    expect(alerts()).toEqual(["No hay conexión. Revisa tu internet y vuelve a intentar."]),
  );
  expect(await title("Claude")).toBeTruthy();
});

test("uno que no existe lo dice", async () => {
  assistantApi();

  openApp(assistantPath(testId(9)));

  expect(await screen.findByText("Este asistente no existe")).toBeTruthy();
});

test("si no carga se puede reintentar", async () => {
  const { answers } = assistantApi();
  const { list } = answers;
  answers.list = () => fail();
  openApp(assistantPath(CLAUDE.id));
  await screen.findByRole("alert");
  answers.list = list;

  await tap("Reintentar");

  expect(await title("Claude")).toBeTruthy();
});
