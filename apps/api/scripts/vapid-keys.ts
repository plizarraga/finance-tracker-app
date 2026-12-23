import { buildVapidEnv } from "./vapid-env.ts";

try {
  process.stdout.write(await buildVapidEnv(process.argv[2] ?? ""));
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
