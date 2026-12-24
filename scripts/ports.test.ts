import { describe, expect, test } from "vite-plus/test";
import { portsFor } from "./ports.ts";

describe("portsFor", () => {
  test("el checkout principal conserva los puertos de siempre", () => {
    expect(portsFor("/repo", false)).toEqual({ web: 5173, api: 8787, e2e: 8793 });
  });

  test("un worktree recibe siempre los mismos puertos, distintos entre sí", () => {
    const ports = portsFor("/repo/.claude/worktrees/uno", true);

    expect(portsFor("/repo/.claude/worktrees/uno", true)).toEqual(ports);
    expect(new Set(Object.values(ports)).size).toBe(3);
  });

  test("dos worktrees no comparten ningún puerto", () => {
    const one = Object.values(portsFor("/repo/.claude/worktrees/uno", true));
    const two = Object.values(portsFor("/repo/.claude/worktrees/dos", true));

    expect(one.filter((port) => two.includes(port))).toEqual([]);
  });

  test("los puertos de un worktree quedan fuera de los del checkout principal y de los efímeros", () => {
    for (let index = 0; index < 500; index += 1) {
      for (const port of Object.values(portsFor(`/repo/${index}`, true))) {
        expect(port).toBeGreaterThanOrEqual(20_000);
        expect(port).toBeLessThan(49_152);
      }
    }
  });
});
