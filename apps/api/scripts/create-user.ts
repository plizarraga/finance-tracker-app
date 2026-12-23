import { createInterface } from "node:readline/promises";
import { executeFile, queryNumbers, TARGETS } from "./d1.ts";
import { buildCreateUserSql } from "./user-sql.ts";

// Se abre desde el principio: con la terminal ya cerrada, abrirla dejaría el proceso colgado en macOS.
const { stderr: terminal } = process;

const countUsers = (target: string[]) =>
  queryNumbers(target, "SELECT COUNT(*) AS n FROM user", ["n"]).n;

async function ask(question: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await rl.question(question);
  } finally {
    rl.close();
  }
}

/** Lee una línea en modo crudo: la terminal no muestra lo que se escribe. */
function askHidden(question: string): Promise<string> {
  const { stdin, stdout } = process;
  stdout.write(question);
  stdin.setRawMode(true);
  stdin.setEncoding("utf8");
  stdin.resume();
  return new Promise((resolve, reject) => {
    let value = "";
    const finish = (settle: () => void) => {
      stdin.off("data", onData);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write("\n");
      settle();
    };
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === "\r" || char === "\n") return finish(() => resolve(value));
        if (char === "\u0003") return finish(() => reject(new Error("Cancelado.")));
        if (char === "\u007f" || char === "\b") value = Array.from(value).slice(0, -1).join("");
        else if (char >= " ") value += char;
      }
    };
    stdin.on("data", onData);
  });
}

async function main() {
  const name = process.argv[2] ?? "";
  const target = TARGETS[name];
  if (!target) throw new Error("Uso: pnpm user:create local|staging|production");
  if (!process.stdin.isTTY) throw new Error("Córrelo en una terminal: los datos se piden ahí.");
  if (countUsers(target) > 0) {
    console.log(`Ya hay un usuario en ${name}. No se hizo nada.`);
    return;
  }

  const email = await ask("Correo: ");
  const fullName = await ask("Nombre: ");
  const password = await askHidden("Contraseña (12 caracteres o más, no se muestra): ");
  if ((await askHidden("Repite la contraseña: ")) !== password) {
    throw new Error("Las contraseñas no coinciden.");
  }
  executeFile(target, await buildCreateUserSql({ email, name: fullName, password }));
  if (countUsers(target) !== 1) throw new Error("El usuario no quedó creado.");
  console.log(`Usuario creado en ${name}.`);
}

try {
  await main();
} catch (error) {
  terminal.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
