import { createInterface } from "node:readline/promises";

/** Pregunta en la terminal y espera la respuesta, que se ve al escribirla. */
export async function ask(question: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await rl.question(question);
  } finally {
    rl.close();
  }
}
