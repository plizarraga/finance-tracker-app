import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { PORTS } from "../../../scripts/ports.ts";

// Sirve la API en el puerto de este checkout. Wrangler pide que exista la carpeta de la web, aunque esté vacía.
mkdirSync("../web/dist", { recursive: true });
const server = spawn("wrangler", ["dev", "--port", String(PORTS.api)], { stdio: "inherit" });
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => server.kill(signal));
}
server.on("exit", (code) => process.exit(code ?? 0));
