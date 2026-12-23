import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vite-plus/test";
import { SETTINGS_PATH } from "@/features/settings/settings-path";
import { alerts, follow, link, tap, tapInSheet, title } from "@/test/actions";
import { openApp } from "@/test/open-app";
import { fail, held, offline } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import { ASSISTANTS_PATH } from "../assistant-paths.ts";
import { assistantApi, CLAUDE } from "../test/assistant-api.ts";
import { buildAssistant } from "../test/assistant.factory.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

const N8N = buildAssistant({ id: testId(2), name: "n8n", canRecord: true });
const GRANT = "¿Dejar que Claude registre?";

const permission = (name: string) =>
  screen.findByRole<HTMLInputElement>("switch", { name: `${name} puede registrar` });
const toggle = async (name: string) => userEvent.click(await permission(name));

test("se entra desde Preferencias y cada asistente dice si solo consulta o también registra", async () => {
  assistantApi({ assistants: [CLAUDE, N8N] });
  openApp(SETTINGS_PATH);

  await follow("Asistentes");

  expect(await title("Asistentes")).toBeTruthy();
  expect((await permission("Claude")).checked).toBe(false);
  expect((await permission("n8n")).checked).toBe(true);
});

test("encender explica qué permite, y sin confirmar no manda nada", async () => {
  const { sent } = assistantApi();
  openApp(ASSISTANTS_PATH);

  await toggle("Claude");
  const sheet = await screen.findByRole("dialog", { name: GRANT });

  expect(sheet.textContent).toContain("registrar gastos, ingresos y transferencias");
  expect(sent.edited).toEqual([]);
});

test("al confirmar queda encendido", async () => {
  const { sent } = assistantApi();
  openApp(ASSISTANTS_PATH);
  await toggle("Claude");

  await tapInSheet(GRANT, "Dejar que registre");

  await waitFor(async () => expect((await permission("Claude")).checked).toBe(true));
  expect(await link(/^Claude.*Consulta y registra/)).toBeTruthy();
  expect(sent.edited).toEqual([{ canRecord: true }]);
});

test("«Cancelar» lo deja apagado", async () => {
  const { sent } = assistantApi();
  openApp(ASSISTANTS_PATH);
  await toggle("Claude");

  await tapInSheet(GRANT, "Cancelar");

  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect((await permission("Claude")).checked).toBe(false);
  expect(sent.edited).toEqual([]);
});

test("apagar no pregunta", async () => {
  const { sent } = assistantApi({ assistants: [N8N] });
  openApp(ASSISTANTS_PATH);

  await toggle("n8n");

  expect(await link(/^n8n.*Solo consulta/)).toBeTruthy();
  expect(sent.edited).toEqual([{ canRecord: false }]);
});

test("mientras se guarda lo dice y no se puede volver a tocar", async () => {
  const { answers } = assistantApi({ assistants: [N8N] });
  answers.edit = held({}).respond;
  openApp(ASSISTANTS_PATH);

  await toggle("n8n");

  expect(await link(/^n8n.*Guardando…/)).toBeTruthy();
  expect((await permission("n8n")).disabled).toBe(true);
});

test("si no se pudo, el interruptor regresa y lo dice", async () => {
  const { answers } = assistantApi({ assistants: [N8N] });
  answers.edit = offline;
  openApp(ASSISTANTS_PATH);

  await toggle("n8n");

  await waitFor(() =>
    expect(alerts()).toEqual([
      "No se cambió el permiso de n8n. No hay conexión. Revisa tu internet y vuelve a intentar.",
    ]),
  );
  expect((await permission("n8n")).checked).toBe(true);
});

test("si se desconectó en otra pestaña lo dice y sale de la lista", async () => {
  const { answers, saved } = assistantApi({ assistants: [N8N] });
  openApp(ASSISTANTS_PATH);
  await permission("n8n");
  saved.assistants = [{ ...N8N, revokedAt: 1 }];
  answers.edit = () =>
    fail(422, "Ya está desconectado; para volver a usarlo, conecta otro.", "assistant_revoked");

  await toggle("n8n");

  await waitFor(() => expect(screen.queryByRole("switch")).toBeNull());
  expect(alerts()).toEqual([
    "No se cambió el permiso de n8n. Ya está desconectado; para volver a usarlo, conecta otro.",
  ]);
});

test("sin asistentes explica para qué sirven y ofrece conectar uno", async () => {
  assistantApi({ assistants: [] });
  openApp(ASSISTANTS_PATH);
  await screen.findByText("Aún no hay asistentes");

  await follow("Conectar un asistente");

  expect(await title("Conectar asistente")).toBeTruthy();
});

test("los desconectados no salen en la lista, pero lo que hicieron se puede ver", async () => {
  assistantApi({ assistants: [{ ...N8N, revokedAt: 1 }] });

  openApp(ASSISTANTS_PATH);

  expect(await link("Lo que han hecho")).toBeTruthy();
  expect(screen.queryByText("n8n")).toBeNull();
});

test("si no carga lo dice, y al reintentar aparecen", async () => {
  const { answers } = assistantApi();
  const { list } = answers;
  answers.list = () => fail();
  openApp(ASSISTANTS_PATH);
  await screen.findByRole("alert");
  answers.list = list;

  await tap("Reintentar");

  expect(await permission("Claude")).toBeTruthy();
});
