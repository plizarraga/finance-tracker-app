import { expect, test } from "vite-plus/test";
import { orphansOf } from "./orphans.ts";

const workerd = (root: string) => `${root}/node_modules/.pnpm/workerd/bin/workerd serve`;

test("solo cuenta los workerd sin padre de este checkout", () => {
  const processes = [
    `  101     1 ${workerd("/repo")}`,
    `  102   900 ${workerd("/repo")}`,
    `  103     1 ${workerd("/repo/.claude/worktrees/otro")}`,
    `  104     1 ${workerd("/cliente")}`,
    "  105     1 /repo/node_modules/.bin/vite",
    "",
  ].join("\n");

  expect(orphansOf(processes, "/repo")).toEqual([101]);
});
