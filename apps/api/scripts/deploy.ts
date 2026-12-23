import { execFileSync } from "node:child_process";

// Construye la web, aplica las migraciones y publica el Worker con el commit en `/health`.
const environment = process.argv[2];
if (environment !== "staging" && environment !== "production") {
  console.error("Uso: pnpm deploy:staging | pnpm deploy:production");
  process.exit(1);
}

const read = (command: string, ...args: string[]) =>
  execFileSync(command, args, { encoding: "utf8" }).trim();
const run = (command: string, ...args: string[]) =>
  void execFileSync(command, args, { stdio: "inherit" });

if (read("git", "status", "--porcelain")) {
  console.error("Hay cambios sin guardar: el commit publicado no diría lo que corre.");
  process.exit(1);
}
const commit = read("git", "rev-parse", "--short", "HEAD");

run("pnpm", "--workspace-root", "build");
run("wrangler", "d1", "migrations", "apply", "DB", "--env", environment, "--remote");
run("wrangler", "deploy", "--env", environment, "--var", `COMMIT_SHA:${commit}`);
