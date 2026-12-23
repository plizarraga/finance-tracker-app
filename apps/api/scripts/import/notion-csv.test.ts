import { expect, test } from "vite-plus/test";
import { parseCsv } from "./csv.ts";
import { parseAmount, parseCreatedAt, parseDay, parseRelation } from "./notion.ts";

test("lee BOM, comillas, comas y saltos de línea dentro de un campo", () => {
  const text = '\uFEFFName,Notes\r\n"Pan, dulce","dijo ""hola""\nadiós"\r\nSolo,\r\n';

  const result = parseCsv(text);

  expect(result).toEqual({
    header: ["Name", "Notes"],
    rows: [
      ["Pan, dulce", 'dijo "hola"\nadiós'],
      ["Solo", ""],
    ],
    problems: [],
  });
});

test("lee un archivo sin BOM ni salto de línea al final", () => {
  const result = parseCsv("A,B\n1,2");

  expect(result).toEqual({ header: ["A", "B"], rows: [["1", "2"]], problems: [] });
});

test("no adivina unas comillas mal puestas, y las dice todas", () => {
  const { problems } = parseCsv('A,B\nmal"puesta,1\nbien,2\n"x"y,3\n"sin cerrar,4\n');

  expect(problems).toEqual([
    expect.stringMatching(/^fila 2: .*comilla/),
    expect.stringMatching(/^fila 4: .*comilla/),
    expect.stringMatching(/^fila 5: .*comilla/),
  ]);
});

test.each([
  ["Café Uno", "Café Uno"],
  ["Café Uno (https://www.notion.so/Caf-Uno-abc?pvs=21)", "Café Uno"],
  ["Fonda, Antojo", "Fonda, Antojo"],
  ["Ajuste (gasto) (https://www.notion.so/x)", "Ajuste (gasto)"],
  ["Untitled (https://www.notion.so/x), Fonda, Antojo (https://www.notion.so/y)", "Fonda, Antojo"],
  ["Untitled (https://www.notion.so/x), Untitled (https://www.notion.so/z), Pan", "Pan"],
  ["Untitled (https://www.notion.so/x)", ""],
  ["", ""],
])("la relación «%s» es «%s»", (text, expected) => {
  const name = parseRelation(text);

  expect(name).toBe(expected);
});

test.each([
  "Uno (https://www.notion.so/x), Dos (https://www.notion.so/y)",
  "Uno (https://www.notion.so/x), Dos",
])("dos relaciones en una celda no se pueden leer: «%s»", (text) => {
  const name = parseRelation(text);

  expect(name).toBeNull();
});

test.each([
  ["$1,234.00", 1_234_000],
  ["$0.07", 70],
  ["$1,000,000.5", 1_000_000_500],
  ["$12.345", 12_345],
])("el monto «%s» son %i milésimos exactos", (text, expected) => {
  const mills = parseAmount(text);

  expect(mills).toBe(expected);
});

test.each(["", "12.00", "-$1.00", "$1,00.00", "$1.2345", "$1.234", "$1.230", "$1e3", "US$1"])(
  "el monto «%s» no se puede leer",
  (text) => {
    const mills = parseAmount(text);

    expect(mills).toBeNull();
  },
);

test.each([
  ["December 31, 2024", "2024-12-31"],
  ["March 5, 2025", "2025-03-05"],
])("la fecha «%s» es %s", (text, expected) => {
  const date = parseDay(text);

  expect(date).toBe(expected);
});

test.each(["2024-12-31", "31/12/2024", "February 30, 2025", "Marzo 5, 2025"])(
  "la fecha «%s» no está en el formato de Notion o no existe",
  (text) => {
    const date = parseDay(text);

    expect(date).toBeNull();
  },
);

const TIJUANA = "America/Tijuana";

/**
 * En Tijuana, el 10 de marzo de 2024 se pasa de las 2:00 a las 3:00, y el 3 de noviembre la 1:30 ocurre
 * dos veces.
 */
test.each([
  ["en invierno", "December 31, 2024 4:05 PM", TIJUANA, "2025-01-01T00:05:00.000Z"],
  ["a las 12 de la noche", "July 1, 2024 12:05 AM", TIJUANA, "2024-07-01T07:05:00.000Z"],
  ["a las 12 del día", "July 1, 2024 12:05 PM", TIJUANA, "2024-07-01T19:05:00.000Z"],
  ["antes del salto de marzo", "March 10, 2024 1:59 AM", TIJUANA, "2024-03-10T09:59:00.000Z"],
  ["después del salto de marzo", "March 10, 2024 3:00 AM", TIJUANA, "2024-03-10T10:00:00.000Z"],
  [
    "la primera de las dos 1:30 de noviembre",
    "November 3, 2024 1:30 AM",
    TIJUANA,
    "2024-11-03T08:30:00.000Z",
  ],
  ["en otra zona", "July 1, 2024 12:05 PM", "America/Mexico_City", "2024-07-01T18:05:00.000Z"],
])("la creación se lee en la zona horaria: %s", (_, text, zone, expected) => {
  const createdAt = parseCreatedAt(text, zone);

  expect(createdAt).toBe(Date.parse(expected));
});

test.each([
  ["una hora que no existió por el cambio de horario", "March 10, 2024 2:30 AM"],
  ["sin hora", "July 1, 2024"],
  ["con las 13 PM", "July 1, 2024 13:05 PM"],
  ["con las 0 AM", "July 1, 2024 0:05 AM"],
])("la creación no se puede leer %s", (_, text) => {
  const createdAt = parseCreatedAt(text, TIJUANA);

  expect(createdAt).toBeNull();
});
