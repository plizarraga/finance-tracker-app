import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { SETTINGS_PATH } from "@/features/settings/settings-path";
import { alerts, follow, link, tap, tapInSheet, title } from "@/test/actions";
import { openApp } from "@/test/open-app";
import { fail, held, offline } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import { ASSISTANTS_PATH } from "../assistant-paths.ts";
import { assistantApi, CLAUDE } from "../test/assistant-api.ts";
import { buildAssistantChange } from "../test/assistant-change.factory.ts";
import { buildAssistant } from "../test/assistant.factory.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));
afterEach(() => vi.useRealTimers());

const MUSE = buildAssistant({ id: testId(2), name: "Muse", canRecord: true });
const GRANT = "¿Dejar que «Claude» escriba?";

const permission = (name: string) =>
  screen.findByRole<HTMLInputElement>("switch", { name: `${name} puede escribir` });
const toggle = async (name: string) => userEvent.click(await permission(name));

test("se entra desde Preferencias y cada asistente dice si es de solo lectura o de lectura y escritura", async () => {
  assistantApi({ assistants: [CLAUDE, MUSE] });
  openApp(SETTINGS_PATH);

  await follow("Asistentes");

  expect(await title("Asistentes")).toBeTruthy();
  expect((await permission("Claude")).checked).toBe(false);
  expect((await permission("Muse")).checked).toBe(true);
  expect(await link(/^Claude.*Solo lectura/)).toBeTruthy();
  expect(await link(/^Muse.*Lectura y escritura/)).toBeTruthy();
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

  await tapInSheet(GRANT, "Dejar que escriba");

  await waitFor(async () => expect((await permission("Claude")).checked).toBe(true));
  expect(await link(/^Claude.*Lectura y escritura/)).toBeTruthy();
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
  const { sent } = assistantApi({ assistants: [MUSE] });
  openApp(ASSISTANTS_PATH);

  await toggle("Muse");

  expect(await link(/^Muse.*Solo lectura/)).toBeTruthy();
  expect(sent.edited).toEqual([{ canRecord: false }]);
});

test("mientras se guarda lo dice y no se puede volver a tocar", async () => {
  const { answers } = assistantApi({ assistants: [MUSE] });
  answers.edit = held({}).respond;
  openApp(ASSISTANTS_PATH);

  await toggle("Muse");

  expect(await link(/^Muse.*Guardando…/)).toBeTruthy();
  expect((await permission("Muse")).disabled).toBe(true);
});

test("si no se pudo, el interruptor regresa y lo dice", async () => {
  const { answers } = assistantApi({ assistants: [MUSE] });
  answers.edit = offline;
  openApp(ASSISTANTS_PATH);

  await toggle("Muse");

  await waitFor(() =>
    expect(alerts()).toEqual([
      "No se cambió el permiso de «Muse». No hay conexión. Revisa tu internet y vuelve a intentar.",
    ]),
  );
  expect((await permission("Muse")).checked).toBe(true);
});

test("si se desconectó en otra pestaña lo dice y sale de la lista", async () => {
  const { answers, saved } = assistantApi({ assistants: [MUSE] });
  openApp(ASSISTANTS_PATH);
  await permission("Muse");
  saved.assistants = [{ ...MUSE, revokedAt: 1 }];
  answers.edit = () =>
    fail(422, "Ya está desconectado; para volver a usarlo, conecta otro.", "assistant_revoked");

  await toggle("Muse");

  await waitFor(() => expect(screen.queryByRole("switch")).toBeNull());
  expect(alerts()).toEqual([
    "No se cambió el permiso de «Muse». Ya está desconectado; para volver a usarlo, conecta otro.",
  ]);
});

test("si nunca hubo asistentes explica para qué sirven y ofrece conectar uno", async () => {
  assistantApi({ assistants: [] });
  openApp(ASSISTANTS_PATH);
  await screen.findByText("Aún no hay asistentes");

  await follow("Conectar un asistente");

  expect(await title("Conectar asistente")).toBeTruthy();
});

test("los desconectados salen aparte, sin interruptor y con la fecha en que se desconectaron", async () => {
  const revokedAt = new Date(2020, 2, 10, 12).getTime();
  assistantApi({ assistants: [CLAUDE, { ...MUSE, revokedAt }] });

  openApp(ASSISTANTS_PATH);

  const section = await screen.findByRole("region", { name: "Desconectados" });
  expect(
    within(section).getByRole("link", { name: /^Muse.*Desconectado el 10 mar 2020/ }),
  ).toBeTruthy();
  expect(screen.getAllByRole("switch")).toHaveLength(1);
});

test("si nunca hubo asistentes no ofrece ver lo que han hecho", async () => {
  assistantApi({ assistants: [] });

  openApp(ASSISTANTS_PATH);

  expect(await screen.findByText("Aún no hay asistentes")).toBeTruthy();
  expect(screen.queryByRole("link", { name: "Lo que han hecho" })).toBeNull();
});

test("con asistentes, aunque estén desconectados, ofrece el historial sin consultarlo antes", async () => {
  const { requests } = assistantApi({ assistants: [{ ...CLAUDE, revokedAt: 1 }] });

  openApp(ASSISTANTS_PATH);

  expect(await screen.findByText("No hay asistentes conectados")).toBeTruthy();
  expect(await link("Lo que han hecho")).toBeTruthy();
  expect(requests.filter((path) => path.startsWith("/assistants/changes"))).toEqual([]);
});

test("si no se pudo saber si hay historial, lo ofrece y se puede conectar uno", async () => {
  const { answers } = assistantApi({ assistants: [] });
  answers.changes = offline;

  openApp(ASSISTANTS_PATH);

  expect(await link("Lo que han hecho")).toBeTruthy();
  expect(await link("Conectar un asistente")).toBeTruthy();
});

test("aunque ya no quede ninguno, lo que hicieron se puede ver", async () => {
  assistantApi({ assistants: [], changes: [buildAssistantChange()] });
  openApp(ASSISTANTS_PATH);
  await screen.findByText("No hay asistentes conectados");

  await follow("Lo que han hecho");

  expect(await screen.findByText("Despensa")).toBeTruthy();
});

test.each([
  ["caduca en 3 días", new Date(2026, 2, 13, 9), "Solo lectura · Caduca en 3 días"],
  ["ya caducó", new Date(2026, 2, 9, 9), "Solo lectura · Token caducado"],
  ["caduca en meses", new Date(2026, 5, 8, 9), "Solo lectura · Caduca el 8 jun"],
])("si el token %s, su fila lo dice", async (_case, expiresAt, detail) => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 2, 10, 12) });
  assistantApi({ assistants: [{ ...CLAUDE, expiresAt: expiresAt.getTime() }] });

  openApp(ASSISTANTS_PATH);

  expect((await link(/^Claude/)).textContent).toBe(`Claude${detail}`);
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
