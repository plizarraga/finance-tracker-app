import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { alerts, button, follow, link, tap, tapInSheet, tapTwice, title } from "@/test/actions";
import { errorOf, fill, valueOf } from "@/test/fields";
import { openApp } from "@/test/open-app";
import { fail, held, offline } from "@/test/stub-api";
import { ASSISTANTS_PATH, CONNECT_PATH } from "../assistant-paths.ts";
import { assistantApi, TOKEN } from "../test/assistant-api.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));
afterEach(() => vi.restoreAllMocks());

const LEAVE = "¿Salir sin copiar el token?";

/** Conecta uno con el nombre propuesto y espera su token. */
async function connect() {
  const router = openApp(ASSISTANTS_PATH);
  await follow("Conectar otro");
  await tap("Conectar");
  await screen.findByText(TOKEN);
  return router;
}

test("propone el nombre y manda la zona horaria del dispositivo sin preguntarla", async () => {
  const { sent } = assistantApi();
  openApp(CONNECT_PATH);
  const proposed = await valueOf("Nombre");

  await tap("Conectar");
  await screen.findByText(TOKEN);

  expect(proposed).toBe("Claude");
  expect(sent.created).toEqual([
    {
      id: expect.any(String),
      name: "Claude",
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    },
  ]);
});

test("sin nombre no se conecta", async () => {
  const { sent } = assistantApi();
  openApp(CONNECT_PATH);
  await fill("Nombre", " ");

  await tap("Conectar");

  await waitFor(async () => expect(await errorOf("Nombre")).toBe("Escribe un nombre."));
  expect(sent.created).toEqual([]);
});

test("dos toques en Conectar crean uno solo", async () => {
  const { answers, sent } = assistantApi();
  const { create } = answers;
  const answer = held();
  answers.create = async (...args) => {
    await answer.respond();
    return create(...args);
  };
  openApp(CONNECT_PATH);

  await tapTwice("Conectar");
  await button("Conectando…");
  await answer.release();

  expect(await screen.findByText(TOKEN)).toBeTruthy();
  expect(sent.created).toHaveLength(1);
});

test.each([
  ["Copiar dirección", `${window.location.origin}/mcp`, "Dirección copiada"],
  ["Copiar token", TOKEN, "Token copiado"],
  ["Copiar valor de Authorization", `Bearer ${TOKEN}`, "Valor copiado"],
])("«%s» lo pone en el portapapeles y lo anuncia", async (name, copied, announced) => {
  userEvent.setup();
  assistantApi();
  await connect();

  await tap(name);

  await waitFor(() =>
    expect(screen.getAllByRole("status").map(({ textContent }) => textContent)).toContain(
      announced,
    ),
  );
  expect(await navigator.clipboard.readText()).toBe(copied);
});

test("si no se pudo copiar, dice cómo hacerlo a mano", async () => {
  userEvent.setup();
  assistantApi();
  await connect();
  vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("sin permiso"));

  await tap("Copiar token");

  await waitFor(() =>
    expect(alerts()).toEqual(["No se pudo copiar. Mantén presionado el texto para copiarlo."]),
  );
});

test.each(["Listo", "Cerrar"])("«%s» sin haber copiado el token pregunta antes", async (name) => {
  assistantApi();
  await connect();

  await tap(name);
  await tapInSheet(LEAVE, "Cancelar");

  expect(await screen.findByText(TOKEN)).toBeTruthy();
});

test("volver con el gesto del teléfono también pregunta", async () => {
  assistantApi();
  const router = await connect();

  await router.navigate(-1);

  expect(await screen.findByRole("dialog", { name: LEAVE })).toBeTruthy();
  expect(screen.getByText(TOKEN)).toBeTruthy();
});

test("recargar sin haberlo copiado avisa", async () => {
  assistantApi();
  await connect();
  const event = new Event("beforeunload", { cancelable: true });

  window.dispatchEvent(event);

  expect(event.defaultPrevented).toBe(true);
});

test("copiar la dirección no cuenta como haber copiado el token", async () => {
  userEvent.setup();
  assistantApi();
  await connect();
  await tap("Copiar dirección");

  await tap("Listo");

  expect(await screen.findByRole("dialog", { name: LEAVE })).toBeTruthy();
});

test("ya copiado, «Listo» regresa a la lista con el asistente nuevo", async () => {
  userEvent.setup();
  assistantApi({ assistants: [] });
  openApp(ASSISTANTS_PATH);
  await follow("Conectar un asistente");
  await tap("Conectar");
  await tap("Copiar token");

  await tap("Listo");

  expect(await title("Asistentes")).toBeTruthy();
  expect(await link(/^Claude/)).toBeTruthy();
});

test("se puede salir sin copiarlo si se confirma", async () => {
  assistantApi();
  await connect();
  await tap("Listo");

  await tapInSheet(LEAVE, "Salir sin copiarlo");

  expect(await title("Asistentes")).toBeTruthy();
});

test("el token no queda en la dirección, el historial, lo guardado en el teléfono ni la consola", async () => {
  userEvent.setup();
  const logs = (["log", "info", "warn", "error", "debug"] as const).map((level) =>
    vi.spyOn(console, level),
  );
  assistantApi();
  const router = await connect();
  await tap("Copiar token");
  const shown = JSON.stringify(router.state.location);
  await tap("Listo");
  await title("Asistentes");

  const kept = JSON.stringify([
    shown,
    router.state.location,
    window.location.href,
    window.history.state,
    Object.entries(localStorage),
    Object.entries(sessionStorage),
    logs.map(({ mock }) => mock.calls),
  ]);

  expect(kept).not.toContain(TOKEN);
  expect(document.body.innerHTML).not.toContain(TOKEN);
});

test("reabrir la pantalla no vuelve a enseñar el token", async () => {
  userEvent.setup();
  assistantApi();
  const router = await connect();
  await tap("Copiar token");
  await tap("Listo");
  await title("Asistentes");

  await router.navigate(CONNECT_PATH);

  expect(await valueOf("Nombre")).toBe("Claude");
  expect(screen.queryByText(TOKEN)).toBeNull();
});

test("si falla lo dice, y reintentar manda el mismo id", async () => {
  const { answers, sent } = assistantApi();
  const { create } = answers;
  answers.create = offline;
  openApp(CONNECT_PATH);
  await tap("Conectar");
  await screen.findByRole("alert");
  answers.create = create;

  await tap("Conectar");

  expect(await screen.findByText(TOKEN)).toBeTruthy();
  const [first, second] = sent.created as { id: string }[];
  expect(second?.id).toBe(first?.id);
});

test.each([
  ["la repetición llega sin token", () => ({ assistant: {}, token: null })],
  ["ya se guardó con otros datos", () => fail(409, "Ese id ya se usó.", "id_already_used")],
])("si %s, lo explica y conecta otro en su lugar", async (_case, repeated) => {
  const { answers, requests, sent } = assistantApi();
  const { create } = answers;
  answers.create = repeated;
  openApp(CONNECT_PATH);
  await tap("Conectar");
  await screen.findByText(/su token ya no se puede ver/);
  answers.create = create;

  await tap("Desconectarlo y crear otro");

  expect(await screen.findByText(TOKEN)).toBeTruthy();
  const [lost, replacement] = sent.created as { id: string }[];
  expect(requests).toContain(`POST /assistants/${lost?.id}/revoke`);
  expect(replacement?.id).not.toBe(lost?.id);
});
