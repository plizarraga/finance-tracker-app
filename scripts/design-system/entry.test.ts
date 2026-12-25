import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "vite-plus/test";

const SHARED = path.resolve(import.meta.dirname, "../../apps/web/src/shared/components");

test("cada componente compartido está en el Design System", () => {
  const entry = readFileSync(`${import.meta.dirname}/entry.tsx`, "utf8");
  const missing = readdirSync(SHARED)
    .filter((file) => file.endsWith(".tsx") && !file.endsWith(".test.tsx"))
    .map((file) => path.basename(file, ".tsx"))
    .filter((name) => !entry.includes(`from "@/shared/components/${name}";`));

  expect(
    missing,
    "Agrégalo en scripts/design-system/entry.tsx. Al integrar, súbelo con su nota y su muestra: docs/agents/design.md",
  ).toEqual([]);
});
