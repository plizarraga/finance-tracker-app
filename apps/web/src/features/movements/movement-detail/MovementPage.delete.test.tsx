import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Movement } from "contract";
import { expect, test, vi } from "vite-plus/test";
import { sheetButton, tap, tapInSheet, title } from "@/test/actions";
import { fill, valueOf } from "@/test/fields";
import { testId } from "@/test/test-id";
import { GROCERIES, movementApi, openMovement } from "../test/movement-page.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

const QUESTION = "¿Borrar «Despensa»?";

/** Lo borra y deshace desde la lista. Devuelve lo que se mandó al deshacer. */
async function deleteAndUndo(sent: { method: string; body: unknown }[]) {
  await tap("Borrar gasto");
  await tapInSheet(QUESTION, "Borrar gasto");
  await tap("Deshacer");
  await waitFor(() => {
    if (sent.length < 2) throw new Error("Todavía no se deshace");
  });
  return sent.at(-1);
}

test("se borra y vuelve a la lista, que lo dice", async () => {
  const { sent } = movementApi();
  await openMovement();
  await tap("Borrar gasto");

  await tapInSheet(QUESTION, "Borrar gasto");

  expect(await title("Movimientos")).toBeTruthy();
  expect(await screen.findByText("Se borró «Despensa»")).toBeTruthy();
  expect(sent).toEqual([{ method: "DELETE", id: GROCERIES.id, body: undefined }]);
});

test("«Deshacer» en la lista lo deja igual, aunque su cuenta ya esté archivada", async () => {
  const { sent } = movementApi();
  await openMovement();

  const undone = await deleteAndUndo(sent);

  expect(undone).toMatchObject({
    method: "POST",
    body: {
      id: GROCERIES.id,
      restore: true,
      date: "2026-11-03",
      templateId: testId(301),
      templateDueDate: "2026-11-01",
    },
  });
  expect(sent).toHaveLength(2);
});

test("al deshacer, una compra que pasó a otro corte vuelve a ese corte", async () => {
  const { sent } = movementApi({ movement: { ...GROCERIES, statementDate: "2026-12-12" } });
  await openMovement();

  const undone = await deleteAndUndo(sent);

  expect(undone).toMatchObject({ body: { restore: true, statementDate: "2026-12-12" } });
});

test("«Cancelar» cierra la hoja sin borrarlo ni salir", async () => {
  const { sent } = movementApi();
  const router = await openMovement();
  await tap("Borrar gasto");

  await tapInSheet(QUESTION, "Cancelar");

  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(router.state.location.pathname).toBe(`/movimientos/${GROCERIES.id}`);
  expect(sent).toEqual([]);
});

test("«Cancelar» conserva lo escrito", async () => {
  movementApi();
  await openMovement();
  await fill("Nota", "Con vales");
  await tap("Borrar gasto");

  await tapInSheet(QUESTION, "Cancelar");

  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(await valueOf("Nota")).toBe("Con vales");
});

test("confirmar con un doble toque lo borra una sola vez", async () => {
  const { sent } = movementApi();
  await openMovement();
  await tap("Borrar gasto");

  await userEvent.dblClick(await sheetButton(QUESTION, "Borrar gasto"));

  expect(await screen.findByText("Se borró «Despensa»")).toBeTruthy();
  expect(sent).toEqual([{ method: "DELETE", id: GROCERIES.id, body: undefined }]);
});

test.each<[string, Partial<Movement>, string]>([
  ["Borrar gasto", {}, "Deja de contar en el saldo de «Nómina» y en tus sumas."],
  ["Borrar ingreso", { type: "income" }, "Deja de contar en el saldo de «Nómina» y en tus sumas."],
  [
    "Borrar transferencia",
    { type: "transfer", categoryId: null, toAccountId: testId(102) },
    "Deja de contar en los saldos de «Nómina» y «Efectivo».",
  ],
])("«%s» pregunta por su nombre y dice qué cambia", async (name, change, description) => {
  movementApi({ movement: { ...GROCERIES, ...change } });
  await openMovement();

  await tap(name);

  expect(await screen.findByRole("dialog", { name: QUESTION, description })).toBeTruthy();
});
