import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";

const SCRIPT = resolve(import.meta.dirname, "exclusive.ts");
let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "exclusive-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function start(command: string) {
  const child = spawn(process.execPath, [SCRIPT, command], {
    env: { ...process.env, EXCLUSIVE_LOCK_FILE: join(dir, "lock.db") },
    stdio: ["ignore", "ignore", "pipe"],
  });
  let stderr = "";
  child.stderr.on("data", (chunk) => (stderr += chunk));
  const exit = new Promise<number | null>((done) => child.on("exit", done));
  return { child, exit, stderr: () => stderr };
}

const started = (file: string) =>
  vi.waitFor(() => expect(existsSync(join(dir, file))).toBe(true), { timeout: 10_000 });

test("la segunda suite espera a la primera y dice a quién", async () => {
  const log = join(dir, "log");
  const first = start(`touch ${dir}/first; sleep 1; echo primera >> ${log}`);
  await started("first");
  const second = start(`echo segunda >> ${log}`);

  expect(await Promise.all([first.exit, second.exit])).toEqual([0, 0]);
  expect(readFileSync(log, "utf8")).toBe("primera\nsegunda\n");
  expect(second.stderr()).toContain(`pid ${first.child.pid}`);
}, 20_000);

test("si la primera muere de golpe, la siguiente entra", async () => {
  const first = start(`touch ${dir}/first; sleep 3`);
  await started("first");
  first.child.kill("SIGKILL");
  await first.exit;

  expect(await start("true").exit).toBe(0);
}, 20_000);

test("termina con el código del comando", async () => {
  expect(await start("exit 7").exit).toBe(7);
}, 20_000);

test("una suite que se llama a sí misma falla en vez de esperarse", async () => {
  expect(await start(`"${process.execPath}" "${SCRIPT}" true`).exit).toBe(1);
}, 20_000);
