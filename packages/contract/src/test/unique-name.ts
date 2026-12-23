import { faker } from "@faker-js/faker/locale/es_MX";

/** Un nombre que no se repite en la prueba: cuentas y categorías no aceptan dos iguales. */
export const uniqueName = () => `${faker.word.noun()} ${faker.string.alphanumeric(8)}`;
