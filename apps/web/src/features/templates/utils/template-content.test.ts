import { expect, test } from "vite-plus/test";
import { makeAccount, makeCategory, testId } from "@/features/movements/test/movement.factory";
import { makeTemplate } from "../test/template.factory.ts";
import { hasArchived, matchesSearch, movementFrom, templateInput } from "./template-content.ts";

const TODAY = "2026-12-22";
const due = makeTemplate({ repeatMonths: 1, nextDate: "2026-12-20", anchorDay: 20, note: "Plan" });

test("registrar una que toca manda la fecha que tocaba, y se guarda con la de hoy", () => {
  expect(movementFrom(due, TODAY)).toEqual({
    type: "expense",
    name: "Celular",
    cents: 30_000,
    accountId: testId(101),
    categoryId: testId(201),
    note: "Plan",
    date: "2026-12-22",
    templateId: due.id,
    templateDueDate: "2026-12-20",
  });
});

test("si todavía no toca, registrarla no adelanta su fecha", () => {
  const later = makeTemplate({ repeatMonths: 1, nextDate: "2026-12-23", anchorDay: 23 });
  expect(movementFrom(later, TODAY)).not.toHaveProperty("templateDueDate");
});

test("lo cambiado al capturar gana, sin tocar la plantilla", () => {
  const changed = movementFrom(due, TODAY, { name: "Celular: recarga", cents: 9_900 });
  expect(changed).toMatchObject({ name: "Celular: recarga", cents: 9_900 });
  expect(due.name).toBe("Celular");
});

test("una transferencia manda su destino y no una categoría", () => {
  const transfer = makeTemplate({ type: "transfer", categoryId: null, toAccountId: testId(102) });
  expect(templateInput(transfer)).toEqual({
    type: "transfer",
    name: "Celular",
    cents: 30_000,
    accountId: testId(101),
    toAccountId: testId(102),
    note: "",
    pinned: false,
    repeatMonths: null,
    nextDate: null,
  });
});

test("se nota si usa una cuenta o una categoría archivada", () => {
  const active = [makeAccount(testId(101), "Nómina"), makeCategory(testId(201), "Servicios")];
  const archivedAccount = [
    makeAccount(testId(101), "Nómina", { archived: true }),
    makeCategory(testId(201), "Servicios"),
  ];
  const archivedCategory = [
    makeAccount(testId(101), "Nómina"),
    makeCategory(testId(201), "Servicios", { archived: true }),
  ];
  expect(hasArchived(due, active)).toBe(false);
  expect(hasArchived(due, archivedAccount)).toBe(true);
  expect(hasArchived(due, archivedCategory)).toBe(true);
});

test("la búsqueda no distingue acentos ni mayúsculas, y pide todas las palabras", () => {
  const phone = makeTemplate({ name: "Recarga del teléfono" });
  expect(matchesSearch(phone, "TELEFONO rec")).toBe(true);
  expect(matchesSearch(phone, "telefono luz")).toBe(false);
  expect(matchesSearch(phone, "  ")).toBe(true);
});
