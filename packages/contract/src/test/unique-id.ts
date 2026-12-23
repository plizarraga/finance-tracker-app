import { faker } from "@faker-js/faker/locale/es_MX";

/** Un id que sale de la semilla de las pruebas; fuera de ellas, cada vez es otro. */
export const uniqueId = () => faker.string.uuid();
