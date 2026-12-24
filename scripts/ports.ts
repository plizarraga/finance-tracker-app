import { createHash } from "node:crypto";
import { statSync } from "node:fs";
import { resolve } from "node:path";

/*
 * Los puertos locales de este checkout. El principal usa los de siempre; cada worktree, los suyos, que salen de su ruta
 * y no cambian. Así varias sesiones abren la app y corren e2e a la vez sin toparse.
 * `pnpm ports` los imprime.
 */
export type Ports = { web: number; api: number; e2e: number };

const MAIN: Ports = { web: 5173, api: 8787, e2e: 8793 };
/** De 20000 a 47999: abajo de los puertos que macOS reparte solo (49152 en adelante). */
const FIRST = 20_000;
const SLOTS = 2_800;
const SLOT_SIZE = 10;

export function portsFor(root: string, isWorktree: boolean): Ports {
  if (!isWorktree) return MAIN;
  const slot = createHash("sha256").update(root).digest().readUInt32BE(0) % SLOTS;
  const first = FIRST + slot * SLOT_SIZE;
  return { web: first, api: first + 1, e2e: first + 2 };
}

const root = resolve(import.meta.dirname, "..");
/** En un worktree, `.git` es un archivo que apunta al repositorio; en el checkout principal, una carpeta. */
const isWorktree = statSync(resolve(root, ".git"), { throwIfNoEntry: false })?.isFile() ?? false;

export const PORTS = portsFor(root, isWorktree);

if (import.meta.main) {
  console.log(`app  http://localhost:${PORTS.web}`);
  console.log(`API  http://localhost:${PORTS.api}`);
  console.log(`e2e  http://localhost:${PORTS.e2e}`);
}
