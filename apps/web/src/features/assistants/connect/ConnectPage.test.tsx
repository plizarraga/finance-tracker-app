import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { alerts, button, follow, link, tap, tapInSheet, tapTwice, title } from "@/test/actions";
import { choose, errorOf, field, fill, optionsOf, valueOf } from "@/test/fields";
import { openApp } from "@/test/open-app";
import { fail, held, offline, shortenTimeouts } from "@/test/stub-api";
import { ASSISTANTS_PATH, CONNECT_PATH } from "../assistant-paths.ts";
import { assistantApi, NEW_TOKEN, TOKEN } from "../test/assistant-api.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));
afterEach(() => vi.restoreAllMocks());

const LEAVE = "¿Salir sin copiar el token?";
const LEAVE_EARLY = "¿Salir antes de ver el token?";
const OFFLINE = "No hay conexión. Revisa tu internet y vuelve a intentar.";

/** Conecta uno llamado Claude y espera su token. */
async function connect() {
  const router = openApp(ASSISTANTS_PATH);
  await follow("Conectar otro");
  await fill("Nombre", "Claude");
  await tap("Conectar");
  await screen.findByText(TOKEN);
  return router;
}

/** Toca «Conectar» y deja la respuesta en camino. `arrive` la entrega. */
async function startConnecting() {
  const { answers } = assistantApi();
  const { create } = answers;
  const answer = held();
  answers.create = async (...args) => {
    await answer.respond();
    return create(...args);
  };
  const router = openApp(ASSISTANTS_PATH);
  await follow("Conectar otro");
  await fill("Nombre", "Claude");
  await tap("Conectar");
  await button("Conectando…");
  return { router, arrive: answer.release };
}

/** Si el navegador preguntaría antes de recargar o cerrar la pestaña. */
function asksBeforeUnload() {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

test("el nombre empieza vacío, con un ejemplo, y al conectar se manda la zona horaria del dispositivo sin preguntarla", async () => {
  const { sent } = assistantApi();
  openApp(CONNECT_PATH);
  const { value, placeholder } = await field("Nombre");
  await fill("Nombre", "Claude");

  await tap("Conectar");
  await screen.findByText(TOKEN);

  expect({ value, placeholder }).toEqual({ value: "", placeholder: "Claude, Muse…" });
  expect(sent.created).toEqual([
    {
      id: expect.any(String),
      name: "Claude",
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      expiresInDays: 90,
    },
  ]);
});

test("propone que el token dure 90 días", async () => {
  assistantApi();

  openApp(CONNECT_PATH);

  expect(await optionsOf("Caducidad")).toEqual(["90 días", "1 año", "Nunca"]);
  expect(await valueOf("Caducidad")).toBe("90");
});

test.each([
  ["1 año", 365],
  ["Nunca", null],
])("con «%s» se manda ese plazo", async (option, expiresInDays) => {
  const { sent } = assistantApi();
  openApp(CONNECT_PATH);
  await fill("Nombre", "Claude");
  await choose("Caducidad", option);

  await tap("Conectar");
  await screen.findByText(TOKEN);

  expect(sent.created).toMatchObject([{ expiresInDays }]);
});

test.each(["", " "])("sin nombre («%s») no se conecta", async (name) => {
  const { sent } = assistantApi();
  openApp(CONNECT_PATH);
  if (name) await fill("Nombre", name);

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
  await fill("Nombre", "Claude");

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

  const asks = asksBeforeUnload();

  expect(asks).toBe(true);
});

test("«Cerrar» mientras se conecta pregunta antes, y al quedarse se ve el token", async () => {
  const { arrive } = await startConnecting();
  await tap("Cerrar");
  await tapInSheet(LEAVE_EARLY, "Cancelar");

  await arrive();

  expect(await screen.findByText(TOKEN)).toBeTruthy();
});

test("volver con el gesto del teléfono mientras se conecta también pregunta", async () => {
  const { router } = await startConnecting();

  await router.navigate(-1);

  expect(await screen.findByRole("dialog", { name: LEAVE_EARLY })).toBeTruthy();
});

test("recargar mientras se conecta avisa", async () => {
  await startConnecting();

  const asks = asksBeforeUnload();

  expect(asks).toBe(true);
});

test("si el token llega con la pregunta abierta, se ve el token", async () => {
  const { arrive } = await startConnecting();
  await tap("Cerrar");
  await screen.findByRole("dialog", { name: LEAVE_EARLY });

  await arrive();

  expect(await screen.findByText(TOKEN)).toBeTruthy();
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

test("mientras se conecta se puede salir si se confirma", async () => {
  await startConnecting();
  await tap("Cerrar");

  await tapInSheet(LEAVE_EARLY, "Salir sin verlo");

  expect(await title("Asistentes")).toBeTruthy();
});

test("si falla la conexión se sale sin que pregunte", async () => {
  const { answers } = assistantApi();
  answers.create = offline;
  openApp(ASSISTANTS_PATH);
  await follow("Conectar otro");
  await fill("Nombre", "Claude");
  await tap("Conectar");
  await screen.findByRole("alert");

  await tap("Cerrar");

  expect(await title("Asistentes")).toBeTruthy();
});

test("copiar el token a mano cuenta: se sale sin que pregunte", async () => {
  assistantApi();
  await connect();
  fireEvent.copy(screen.getByText(TOKEN));

  await tap("Listo");

  expect(await title("Asistentes")).toBeTruthy();
});

test("el valor para otro cliente va aparte de los pasos de Claude, y copiarlo cuenta como guardado", async () => {
  userEvent.setup();
  assistantApi();
  await connect();
  const claude = screen.getByRole("region", { name: "En Claude" });
  const others = screen.getByRole("region", { name: "En n8n u otro cliente MCP" });
  const copyValue = { name: "Copiar valor de Authorization" };
  expect(within(claude).queryByRole("button", copyValue)).toBeNull();
  await userEvent.click(within(others).getByRole("button", copyValue));
  await screen.findByRole("button", { name: "Copiado: valor de Authorization" });

  await tap("Listo");

  expect(await title("Asistentes")).toBeTruthy();
});

test("los pasos de Claude llevan a su web en otra pestaña y piden «API key»", async () => {
  assistantApi();
  await connect();

  const claude = screen.getByRole("region", { name: "En Claude" });
  const web = within(claude).getByRole<HTMLAnchorElement>("link", { name: /^Abrir conectores/ });

  expect(web.href).toBe("https://claude.ai/customize/connectors");
  expect(web.target).toBe("_blank");
  expect(web.relList.contains("noopener")).toBe(true);
  expect(claude.textContent).toContain("«API key»");
  expect(claude.textContent).not.toContain("Quita el conector");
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
  await fill("Nombre", "Claude");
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

  expect(await valueOf("Nombre")).toBe("");
  expect(screen.queryByText(TOKEN)).toBeNull();
});

test("si falla lo dice, y reintentar manda el mismo id", async () => {
  const { answers, sent } = assistantApi();
  const { create } = answers;
  answers.create = offline;
  openApp(CONNECT_PATH);
  await fill("Nombre", "Claude");
  await tap("Conectar");
  await screen.findByRole("alert");
  answers.create = create;

  await tap("Conectar");

  expect(await screen.findByText(TOKEN)).toBeTruthy();
  const [first, second] = sent.created as { id: string }[];
  expect(second?.id).toBe(first?.id);
});

/** El primer intento lo crea, pero su respuesta se pierde. Al repetirlo, la API ya no tiene su token. */
async function connectLosingTheAnswer() {
  const api = assistantApi({ assistants: [] });
  const { create } = api.answers;
  api.answers.create = (...args) => {
    void create(...args);
    return offline();
  };
  openApp(CONNECT_PATH);
  await fill("Nombre", "Claude");
  await tap("Conectar");
  await screen.findByRole("alert");
  api.answers.create = () => ({ assistant: api.saved.assistants[0], token: null });
  return api;
}

test("si la respuesta se perdió, reintentar cambia ese token por uno que sí se ve", async () => {
  const { saved, sent } = await connectLosingTheAnswer();

  await tap("Conectar");

  expect(await screen.findByText(NEW_TOKEN)).toBeTruthy();
  expect(sent.tokens).toEqual([{ tokenVersion: 1, expiresInDays: 90 }]);
  expect(saved.assistants).toHaveLength(1);
});

test("si la respuesta se perdió y se cambió lo escrito, reintentar deja lo último", async () => {
  const { answers, saved, sent } = await connectLosingTheAnswer();
  answers.create = () => fail(409, "Ese id ya se usó.", "id_already_used");
  await fill("Nombre", "n8n");
  await choose("Caducidad", "Nunca");

  await tap("Conectar");

  expect(await screen.findByText(NEW_TOKEN)).toBeTruthy();
  expect(saved.assistants).toMatchObject([{ name: "n8n" }]);
  expect(sent.tokens).toEqual([{ tokenVersion: 1, expiresInDays: null }]);
});

test("si también se pierde el token que lo reemplaza, se puede volver a intentar", async () => {
  const { answers } = await connectLosingTheAnswer();
  const { token } = answers;
  answers.token = (...args) => {
    void token(...args);
    return offline();
  };
  await tap("Conectar");
  await screen.findByRole("alert");
  answers.token = token;

  await tap("Conectar");

  expect(await screen.findByText(NEW_TOKEN)).toBeTruthy();
});

test("si al recuperarlo la lista no contesta, deja de esperar y se puede reintentar", async () => {
  const { answers } = await connectLosingTheAnswer();
  const { list } = answers;
  shortenTimeouts();
  answers.list = held().respond;
  await tap("Conectar");
  await waitFor(() => expect(alerts()).toEqual([OFFLINE]));
  vi.restoreAllMocks();
  answers.list = list;

  await tap("Conectar");

  expect(await screen.findByText(NEW_TOKEN)).toBeTruthy();
});

test("si se eliminó antes de recuperar su token lo dice, en vez de culpar a la conexión", async () => {
  const { saved } = await connectLosingTheAnswer();
  saved.assistants = [];

  await tap("Conectar");

  await waitFor(() =>
    expect(alerts()).toEqual([
      "Este asistente se eliminó antes de ver su token. Sal de esta pantalla y conecta otro.",
    ]),
  );
});
