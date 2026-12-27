import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { alerts, button, follow, tap, tapInSheet, title } from "@/test/actions";
import { openApp } from "@/test/open-app";
import { fail, held } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import { assistantPath, CHANGES_PATH } from "../assistant-paths.ts";
import { assistantApi, CLAUDE } from "../test/assistant-api.ts";
import { buildAssistantChange, buildSnapshot } from "../test/assistant-change.factory.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));
// El día siguiente a los cambios de la fábrica.
beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 23, 12) }));
afterEach(() => void vi.useRealTimers());

const CREATED = buildAssistantChange();
const EDITED = buildAssistantChange({
  id: testId(302),
  action: "edit",
  before: buildSnapshot({ cents: 80000, accountId: testId(102) }),
});
const UNDO_CREATE = "¿Deshacer «Despensa»?";

/** La fila de un cambio, por el nombre de su movimiento. */
const row = (name: string) =>
  waitFor(() => {
    const rows = screen.getAllByRole("listitem");
    const found = rows.find((item) => within(item).queryByText(name));
    if (!found) throw new Error(`«${name}» no está en la lista`);
    return found;
  });

test("cada alta dice quién la registró, a qué hora y cuánto fue, bajo su día", async () => {
  assistantApi({ changes: [CREATED] });

  openApp(CHANGES_PATH);

  const { textContent } = await row("Despensa");
  expect(textContent).toMatch(/Claude registró.*2:05/);
  expect(textContent).toContain("Gasto, −$845.00");
  expect(screen.getByRole("heading", { level: 2, name: "Ayer" })).toBeTruthy();
});

test("una corrección dice qué cambió, de qué a qué", async () => {
  assistantApi({ changes: [EDITED] });

  openApp(CHANGES_PATH);

  const changed = within(await row("Despensa"))
    .getAllByRole("listitem")
    .map(({ textContent }) => textContent);
  expect(changed).toEqual(["Monto: de $800.00 a $845.00", "Cuenta: de Efectivo a Nómina"]);
});

test("un nombre con HTML o con un enlace se lee como texto", async () => {
  const name = "<img src=x onerror=alert(1)> https://example.com";
  assistantApi({ changes: [buildAssistantChange({ after: buildSnapshot({ name }) })] });

  openApp(CHANGES_PATH);

  const change = within(await row(name));
  expect(change.queryByRole("img")).toBeNull();
  expect(change.queryByRole("link")).toBeNull();
});

test("desde un asistente solo se ve lo suyo", async () => {
  const other = buildAssistantChange({
    id: testId(303),
    assistantId: testId(2),
    assistantName: "Muse",
    after: buildSnapshot({ name: "Gasolina" }),
  });
  assistantApi({ changes: [CREATED, other] });
  openApp(assistantPath(CLAUDE.id));

  await follow("Lo que ha hecho");

  expect(await title("Lo que ha hecho")).toBeTruthy();
  expect(await row("Despensa")).toBeTruthy();
  expect(screen.queryByText("Gasolina")).toBeNull();
});

test("deshacer un alta avisa que borra el movimiento y pide confirmarlo", async () => {
  const { requests, undoPaths } = assistantApi({ changes: [CREATED] });
  openApp(CHANGES_PATH);

  await tap("Deshacer Despensa");
  const sheet = await screen.findByRole("dialog", { name: UNDO_CREATE });

  expect(sheet.textContent).toContain("Se borra el gasto de $845.00");
  expect(requests).not.toContain(undoPaths[0]);
});

test("al confirmar queda deshecho y ya no se ofrece", async () => {
  assistantApi({ changes: [CREATED] });
  openApp(CHANGES_PATH);
  await tap("Deshacer Despensa");

  await tapInSheet(UNDO_CREATE, "Deshacer");

  await waitFor(async () => expect((await row("Despensa")).textContent).toContain("Deshecho"));
  expect(screen.queryByRole("button", { name: "Deshacer Despensa" })).toBeNull();
});

test("deshacer una corrección no pregunta, y mientras tanto lo dice", async () => {
  const { answers } = assistantApi({ changes: [EDITED] });
  answers.undo = held().respond;
  openApp(CHANGES_PATH);

  await tap("Deshacer Despensa");

  expect((await button("Deshaciendo… Despensa")).disabled).toBe(true);
});

test("tras deshacer se piden otra vez las cuentas", async () => {
  const { requests } = assistantApi({ changes: [EDITED] });
  openApp(CHANGES_PATH);
  await row("Despensa");
  const before = requests.filter((request) => request.startsWith("/accounts?")).length;

  await tap("Deshacer Despensa");

  await waitFor(() =>
    expect(requests.filter((request) => request.startsWith("/accounts?")).length).toBeGreaterThan(
      before,
    ),
  );
});

test.each([
  [
    "el movimiento cambió después",
    "movement_changed_later",
    "Este movimiento cambió después. Si lo corrigió un asistente, deshaz primero esa corrección; si lo cambiaste tú, corrígelo desde Movimientos.",
  ],
  ["su mes está cerrado", "month_closed", "Diciembre está cerrado."],
])("si %s no se deshace y dice por qué", async (_case, code, message) => {
  const { answers } = assistantApi({ changes: [EDITED] });
  answers.undo = () => fail(409, "Diciembre está cerrado.", code);
  openApp(CHANGES_PATH);

  await tap("Deshacer Despensa");

  await waitFor(() => expect(alerts()).toEqual([message]));
});

test("lo anterior se trae con «Ver anteriores»", async () => {
  const { answers } = assistantApi();
  const older = buildAssistantChange({
    id: testId(304),
    after: buildSnapshot({ name: "Gasolina" }),
  });
  answers.changes = ({ cursor }) =>
    cursor
      ? { changes: [older], nextCursor: null }
      : { changes: [CREATED], nextCursor: `1,${CREATED.id}` };
  openApp(CHANGES_PATH);
  await row("Despensa");

  await tap("Ver anteriores");

  expect(await row("Gasolina")).toBeTruthy();
});

test("sin cambios lo dice", async () => {
  assistantApi();

  openApp(CHANGES_PATH);

  expect(await screen.findByText("Aún no hay nada")).toBeTruthy();
});

test("si no carga se puede reintentar", async () => {
  const { answers } = assistantApi({ changes: [CREATED] });
  const { changes } = answers;
  answers.changes = () => fail();
  openApp(CHANGES_PATH);
  await screen.findByRole("alert");
  answers.changes = changes;

  await tap("Reintentar");

  expect(await row("Despensa")).toBeTruthy();
});
