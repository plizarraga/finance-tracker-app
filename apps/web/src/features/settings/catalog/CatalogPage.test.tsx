import { screen, within } from "@testing-library/react";
import { expect, test, vi } from "vite-plus/test";
import { categoryApi } from "@/features/categories/test/category-api";
import { openApp } from "@/test/open-app";
import { CATALOG_PATH } from "../settings-path.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

test("la lista separa gastos, ingresos y, al final, las archivadas", async () => {
  categoryApi();

  openApp(CATALOG_PATH);
  const sections = (await screen.findAllByRole("region")).map((region) => ({
    title: within(region).getByRole("heading", { level: 2 }).textContent,
    rows: within(region)
      .queryAllByRole("link")
      .map(({ textContent }) => textContent?.trim()),
  }));

  expect(sections).toEqual([
    { title: "Cuentas", rows: [] },
    { title: "Categorías de gasto", rows: ["ComidaEsencial"] },
    { title: "Categorías de ingreso", rows: ["Sueldo"] },
    { title: "Archivadas", rows: ["ViejaCategoría de gasto"] },
  ]);
});
