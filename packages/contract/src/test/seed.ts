import { faker } from "@faker-js/faker/locale/es_MX";
import { beforeEach, onTestFailed } from "vite-plus/test";

declare global {
  interface ImportMetaEnv {
    readonly VITE_FAKER_SEED?: string;
  }
  interface ImportMeta {
    readonly env: ImportMetaEnv;
  }
}

// Vite busca el texto `import.meta.env.…`: escrito de otra forma, la variable no llega a las pruebas de la API.
const seed = Number(import.meta.env.VITE_FAKER_SEED ?? Date.now() % 1_000_000);

/*
 * Los datos al azar salen de una semilla, y cada prueba empieza desde ella: así una que falla se repite igual aunque
 * corra sola. La de las tablas de casos es otra, para que sus ids no choquen con los de la prueba.
 */
faker.seed(seed + 1);
beforeEach(() => {
  faker.seed(seed);
  onTestFailed(() => {
    console.error(`Para repetir los mismos datos: VITE_FAKER_SEED=${seed}`);
  });
});
