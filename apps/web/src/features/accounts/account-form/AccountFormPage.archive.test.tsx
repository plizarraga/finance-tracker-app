import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vite-plus/test";
import { sheetButton, tap, title } from "@/test/actions";
import { openApp } from "@/test/open-app";
import { accountApi, ARCHIVE_CARD, EDIT_CARD } from "../test/account-api.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

test("archivar pregunta, y dice que los movimientos se conservan", async () => {
  const { requests } = accountApi();
  openApp(EDIT_CARD);

  await tap("Archivar cuenta");

  expect(
    await screen.findByRole("dialog", {
      name: "¿Archivar «Tarjeta»?",
      description: "Ya no la puedes elegir al registrar. Sus movimientos se conservan.",
    }),
  ).toBeTruthy();
  expect(requests).not.toContain(ARCHIVE_CARD);
});

test("al confirmar la pasa a las archivadas una sola vez, aunque se toque dos veces", async () => {
  const { requests } = accountApi();
  openApp(EDIT_CARD);
  await tap("Archivar cuenta");

  await userEvent.dblClick(await sheetButton("¿Archivar «Tarjeta»?", "Archivar cuenta"));

  expect(await title("Cuentas y categorías")).toBeTruthy();
  const archived = await screen.findByRole("region", { name: "Archivadas" });
  expect(archived.textContent).toContain("Tarjeta");
  expect(requests.filter((one) => one === ARCHIVE_CARD)).toHaveLength(1);
});

test("«Cancelar» no la archiva", async () => {
  const { requests } = accountApi();
  openApp(EDIT_CARD);
  await tap("Archivar cuenta");

  await tap("Cancelar");

  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(requests).not.toContain(ARCHIVE_CARD);
});
