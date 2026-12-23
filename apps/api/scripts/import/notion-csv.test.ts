import { expect, test } from "vite-plus/test";
import { parseCsv } from "./csv.ts";
import { parseAmount, parseCreatedAt, parseDay, parseRelation } from "./notion.ts";

test("lee BOM, comillas, comas y saltos de línea dentro de un campo", () => {
  const text = '\uFEFFName,Notes\r\n"Pan, dulce","dijo ""hola""\nadiós"\r\nSolo,\r\n';
  expect(parseCsv(text)).toEqual({
    header: ["Name", "Notes"],
    rows: [
      ["Pan, dulce", 'dijo "hola"\nadiós'],
      ["Solo", ""],
    ],
    problems: [],
  });
  expect(parseCsv("A,B\n1,2")).toEqual({ header: ["A", "B"], rows: [["1", "2"]], problems: [] });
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
])("la relación «%s» es «%s»", (text, name) => {
  expect(parseRelation(text)).toBe(name);
});

test("dos relaciones en una celda no se pueden leer", () => {
  expect(parseRelation("Uno (https://www.notion.so/x), Dos (https://www.notion.so/y)")).toBeNull();
  expect(parseRelation("Uno (https://www.notion.so/x), Dos")).toBeNull();
});

test("los montos se leen en milésimos exactos", () => {
  expect(parseAmount("$1,234.00")).toBe(1_234_000);
  expect(parseAmount("$0.07")).toBe(70);
  expect(parseAmount("$1,000,000.5")).toBe(1_000_000_500);
  expect(parseAmount("$12.345")).toBe(12_345);
  for (const bad of [
    "",
    "12.00",
    "-$1.00",
    "$1,00.00",
    "$1.2345",
    "$1.234",
    "$1.230",
    "$1e3",
    "US$1",
  ]) {
    expect(parseAmount(bad), bad).toBeNull();
  }
});

test("la fecha solo se lee en el formato de Notion y si existe", () => {
  expect(parseDay("December 31, 2024")).toBe("2024-12-31");
  expect(parseDay("March 5, 2025")).toBe("2025-03-05");
  for (const bad of ["2024-12-31", "31/12/2024", "February 30, 2025", "Marzo 5, 2025"]) {
    expect(parseDay(bad), bad).toBeNull();
  }
});

test("la creación se lee en la zona horaria, también al cambiar el horario", () => {
  const at = (text: string, zone = "America/Tijuana") => {
    const ms = parseCreatedAt(text, zone);
    return ms === null ? null : new Date(ms).toISOString();
  };
  expect(at("December 31, 2024 4:05 PM")).toBe("2025-01-01T00:05:00.000Z");
  expect(at("July 1, 2024 12:05 AM")).toBe("2024-07-01T07:05:00.000Z");
  expect(at("July 1, 2024 12:05 PM")).toBe("2024-07-01T19:05:00.000Z");
  // El 10 de marzo de 2024, de las 2:00 se pasa a las 3:00: las 2:30 no existieron.
  expect(at("March 10, 2024 1:59 AM")).toBe("2024-03-10T09:59:00.000Z");
  expect(at("March 10, 2024 3:00 AM")).toBe("2024-03-10T10:00:00.000Z");
  expect(at("March 10, 2024 2:30 AM")).toBeNull();
  // El 3 de noviembre la 1:30 ocurrió dos veces: se toma la primera.
  expect(at("November 3, 2024 1:30 AM")).toBe("2024-11-03T08:30:00.000Z");
  expect(at("July 1, 2024 12:05 PM", "America/Mexico_City")).toBe("2024-07-01T18:05:00.000Z");
  for (const bad of ["July 1, 2024", "July 1, 2024 13:05 PM", "July 1, 2024 0:05 AM"]) {
    expect(at(bad), bad).toBeNull();
  }
});
