import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { alerts, button, follow, tap, tapInSheet, title } from "@/test/actions";
import { choose, valueOf } from "@/test/fields";
import { openApp } from "@/test/open-app";
import { fail, held, offline, shortenTimeouts } from "@/test/stub-api";
import { assistantPath, assistantTokenPath } from "../assistant-paths.ts";
import { assistantApi, CLAUDE, NEW_TOKEN } from "../test/assistant-api.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));
afterEach(() => vi.restoreAllMocks());

const CHANGE = "¿Cambiar el token de «Claude»?";
const LEAVE = "¿Salir sin copiar el token?";
const LEAVE_EARLY = "¿Salir antes de ver el token?";

async function changeToken() {
  await tap("Cambiar token");
  await tapInSheet(CHANGE, "Cambiar token");
}

test("antes de cambiarlo dice que va a dejar de funcionar hasta pegar el nuevo", async () => {
  const { sent } = assistantApi();
  openApp(assistantPath(CLAUDE.id));
  await follow("Cambiar token");

  await tap("Cambiar token");
  const sheet = await screen.findByRole("dialog", { name: CHANGE });

  expect(sheet.textContent).toContain("va a dejar de funcionar hasta que le pegues el nuevo");
  expect(sent.tokens).toEqual([]);
});

test.each([
  [90, "90"],
  [365, "365"],
  [null, "null"],
] as const)(
  "con un plazo de %s conserva ese plazo y enseña el token nuevo",
  async (expiresInDays, value) => {
    const { sent } = assistantApi({ assistants: [{ ...CLAUDE, expiresInDays, tokenVersion: 4 }] });
    openApp(assistantTokenPath(CLAUDE.id));
    const proposed = await valueOf("Caducidad");

    await changeToken();

    expect(await screen.findByText(NEW_TOKEN)).toBeTruthy();
    expect(proposed).toBe(value);
    expect(sent.tokens).toEqual([{ tokenVersion: 4, expiresInDays }]);
  },
);

test("ahí mismo se elige otro plazo", async () => {
  const { sent } = assistantApi();
  openApp(assistantTokenPath(CLAUDE.id));
  await choose("Caducidad", "1 año");

  await changeToken();

  await screen.findByText(NEW_TOKEN);
  expect(sent.tokens).toEqual([{ tokenVersion: 1, expiresInDays: 365 }]);
});

test("al cambiarlo lo anuncia, y salir sin copiarlo pregunta antes", async () => {
  assistantApi();
  openApp(assistantTokenPath(CLAUDE.id));
  await changeToken();
  await screen.findByText(NEW_TOKEN);
  const announced = screen.getAllByRole("status").map(({ textContent }) => textContent);

  await tap("Listo");

  expect(await screen.findByRole("dialog", { name: LEAVE })).toBeTruthy();
  expect(announced).toContain("Token cambiado. Copia el nuevo.");
});

test("en Claude pide quitar el conector y agregarlo otra vez con el token nuevo", async () => {
  assistantApi();
  openApp(assistantTokenPath(CLAUDE.id));
  await changeToken();
  await screen.findByText(NEW_TOKEN);

  const claude = screen.getByRole("region", { name: "En Claude" });
  const steps = within(claude)
    .getAllByRole("listitem")
    .map(({ textContent }) => textContent);

  expect(steps[1]).toContain("Quita el conector");
  expect(steps[2]).toContain("«Add custom connector»");
  expect(steps[3]).toContain("«API key»");
});

test("ya copiado, «Listo» regresa al asistente y el token no queda en la pantalla", async () => {
  userEvent.setup();
  assistantApi();
  openApp(assistantPath(CLAUDE.id));
  await follow("Cambiar token");
  await changeToken();
  await tap("Copiar token");

  await tap("Listo");

  expect(await title("Claude")).toBeTruthy();
  expect(document.body.innerHTML).not.toContain(NEW_TOKEN);
});

test("«Cerrar» mientras se cambia pregunta antes, y al quedarse se ve el token", async () => {
  const { answers } = assistantApi();
  const { token } = answers;
  const answer = held();
  answers.token = async (...args) => {
    await answer.respond();
    return token(...args);
  };
  openApp(assistantTokenPath(CLAUDE.id));
  await changeToken();
  await button("Cambiando…");
  await tap("Cerrar");
  await tapInSheet(LEAVE_EARLY, "Cancelar");

  await answer.release();

  expect(await screen.findByText(NEW_TOKEN)).toBeTruthy();
});

test("si la respuesta se perdió, se puede volver a cambiar", async () => {
  const { answers, saved, sent } = assistantApi();
  const { token } = answers;
  answers.token = (...args) => {
    void token(...args);
    return offline();
  };
  openApp(assistantTokenPath(CLAUDE.id));
  await changeToken();
  await screen.findByRole("alert");
  answers.token = token;

  await changeToken();

  expect(await screen.findByText(NEW_TOKEN)).toBeTruthy();
  expect(sent.tokens).toMatchObject([{ tokenVersion: 1 }, { tokenVersion: 2 }]);
  expect(saved.assistants).toMatchObject([{ tokenVersion: 3 }]);
});

test("con la red colgada deja de esperar, lo dice y se puede volver a cambiar", async () => {
  const { answers } = assistantApi();
  const { list, token } = answers;
  openApp(assistantTokenPath(CLAUDE.id));
  await valueOf("Caducidad");
  shortenTimeouts();
  answers.token = held().respond;
  answers.list = held().respond;
  await changeToken();
  await waitFor(() =>
    expect(alerts()).toEqual(["No hay conexión. Revisa tu internet y vuelve a intentar."]),
  );
  vi.restoreAllMocks();
  Object.assign(answers, { list, token });

  await changeToken();

  expect(await screen.findByText(NEW_TOKEN)).toBeTruthy();
});

test("si se cambió en otra pestaña lo dice, y al repetir reemplaza el más nuevo", async () => {
  const { answers, saved, sent } = assistantApi();
  const { token } = answers;
  answers.token = () => fail(409, "El token ya se había cambiado.", "token_already_changed");
  openApp(assistantTokenPath(CLAUDE.id));
  await valueOf("Caducidad");
  saved.assistants = [{ ...CLAUDE, tokenVersion: 2 }];
  await changeToken();
  await waitFor(() => expect(alerts()).toEqual(["El token ya se había cambiado."]));
  answers.token = token;

  await changeToken();

  expect(await screen.findByText(NEW_TOKEN)).toBeTruthy();
  expect(sent.tokens).toMatchObject([{ tokenVersion: 1 }, { tokenVersion: 2 }]);
});

test("a uno desconectado no se le ofrece cambiar el token", async () => {
  assistantApi({ assistants: [{ ...CLAUDE, revokedAt: 1 }] });

  openApp(assistantTokenPath(CLAUDE.id));

  expect(await screen.findByText("Este asistente ya está desconectado")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Cambiar token" })).toBeNull();
});
