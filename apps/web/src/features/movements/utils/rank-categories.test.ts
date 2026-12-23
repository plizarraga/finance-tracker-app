import type { MovementTotal } from "contract";
import { expect, test } from "vite-plus/test";
import { buildCategory } from "@/features/categories/test/category.factory";
import { rankCategories } from "./rank-categories.ts";

const used = (key: string | null, count: number): MovementTotal => ({
  type: "expense",
  key,
  toAccountId: null,
  cents: 1,
  count,
  averageCents: 1,
});

test("primero las más usadas, luego el resto por nombre, sin archivadas", () => {
  const categories = [
    buildCategory({ id: "ropa", name: "Ropa" }),
    buildCategory({ id: "agua", name: "Agua" }),
    buildCategory({ id: "exito", name: "Éxito" }),
    buildCategory({ id: "cafe", name: "Café" }),
    buildCategory({ id: "super", name: "Súper" }),
    buildCategory({ id: "gym", name: "Gimnasio", archived: true }),
  ];
  const ranked = rankCategories(categories, [
    used("cafe", 3),
    used("super", 9),
    used("gym", 50),
    used(null, 70),
  ]);
  expect(ranked.map((c) => c.name)).toEqual(["Súper", "Café", "Agua", "Éxito", "Ropa"]);
});
