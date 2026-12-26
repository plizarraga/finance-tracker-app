import { execFileSync } from "node:child_process";

/** Lo que `deploy.ts` y `release.ts` leen de git antes de tocar un ambiente. */
export const read = (command: string, ...args: string[]) =>
  execFileSync(command, args, { encoding: "utf8" }).trim();

export function requireCleanTree(): void {
  if (read("git", "status", "--porcelain")) {
    throw new Error("Hay cambios sin guardar: el commit publicado no diría lo que corre.");
  }
}

/** Producción solo recibe la punta de `main`. Devuelve ese commit. */
export function requireMain(): string {
  read("git", "fetch", "--quiet", "origin", "main");
  const head = read("git", "rev-parse", "HEAD");
  if (head !== read("git", "rev-parse", "origin/main")) {
    throw new Error("Producción se despliega desde `origin/main`, y este commit no es ese.");
  }
  return head;
}

/**
 * Los tags de `origin`, uno por línea, con los commits que le faltan a HEAD y los que lleva después. Se traen aparte de
 * los locales: uno que solo existe aquí no cuenta, y uno local con el mismo nombre no estorba.
 */
export function readOriginTags(...filter: string[]): string {
  const refs = "refs/origin-tags";
  read("git", "fetch", "--quiet", "--prune", "--no-tags", "origin", `+refs/tags/*:${refs}/*`);
  const format = "%(refname:lstrip=2) %(ahead-behind:HEAD)";
  return read("git", "for-each-ref", ...filter, `--format=${format}`, refs);
}
