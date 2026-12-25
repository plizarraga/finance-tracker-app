import { ask } from "./ask.ts";
import { executeFile, queryRows, TARGETS } from "./d1.ts";
import { buildResetPasskeysSql, findOwner, type Owner, OWNERS_SQL } from "./passkeys-sql.ts";

// Se abre desde el principio, como en `create-user.ts`.
const { stderr: terminal } = process;

async function main() {
  const name = process.argv[2] ?? "";
  const target = TARGETS[name];
  if (!target) throw new Error("Uso: pnpm passkeys:reset local|staging|production");
  if (!process.stdin.isTTY) throw new Error("Córrelo en una terminal: el correo se pide ahí.");

  const email = await ask("Correo: ");
  const find = () => findOwner(queryRows<Owner>(target, OWNERS_SQL), email);
  const owner = find();
  if (!owner) {
    console.log(`No hay nadie con ese correo en ${name}. No se hizo nada.`);
    return;
  }
  if (owner.passkeys === 0) {
    console.log(`No tiene passkeys en ${name}: entra con su contraseña. No se hizo nada.`);
    return;
  }

  const count = owner.passkeys === 1 ? "1 passkey" : `${owner.passkeys} passkeys`;
  console.log(`Se va a borrar ${count} en ${name}. Después se entra con la contraseña.`);
  if ((await ask(`Escribe «${name}» para borrar: `)).trim() !== name) {
    throw new Error("No se confirmó. No se borró nada.");
  }
  executeFile(target, buildResetPasskeysSql(owner.id));
  if (find()?.passkeys !== 0) throw new Error("Las passkeys no quedaron borradas.");
  console.log(`Listo: ${count} menos en ${name}. Ya se entra con la contraseña.`);
}

try {
  await main();
} catch (error) {
  terminal.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
