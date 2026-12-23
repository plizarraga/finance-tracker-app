import { screen } from "@testing-library/react";
import { expect, test, vi } from "vite-plus/test";
import { openApp } from "@/test/open-app";
import { GROCERIES, movementApi, openMovement } from "../test/movement-page.ts";
import { buildMovement } from "../test/movement.factory.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

/** Los botones a la vista, por el nombre que se lee o se escucha. */
const buttons = () =>
  screen
    .getAllByRole("button")
    .map((button) => button.getAttribute("aria-label") ?? button.textContent);

test("uno de antes de que empezara su cuenta se ve sin botones y dice por qué", async () => {
  movementApi({ movement: { ...GROCERIES, date: "2026-05-20" } });

  await openMovement();

  expect(await screen.findByText(/cuando empieza la cuenta «Nómina»/)).toBeTruthy();
  expect(screen.getByText("−$845.00")).toBeTruthy();
  expect(buttons()).toEqual(["Volver"]);
});

test("un ajuste se ve sin botones y dice por qué", async () => {
  movementApi({ movement: buildMovement({ type: "adjustment", name: "", cents: -500 }) });

  await openMovement();

  expect(await screen.findByText(/ajuste/)).toBeTruthy();
  expect(buttons()).toEqual(["Volver"]);
});

test("por un enlace sin nada cargado dice que no lo encontró, sin pedirlo", async () => {
  const { requests } = movementApi();

  openApp(`/movimientos/${GROCERIES.id}`);

  expect(await screen.findByText("No se encontró este movimiento")).toBeTruthy();
  expect(requests).not.toContain(`/movements/${GROCERIES.id}`);
});
