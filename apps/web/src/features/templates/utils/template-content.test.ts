import { expect, test } from "vite-plus/test";
import { buildAccount } from "@/features/accounts/test/account.factory";
import { buildCategory } from "@/features/categories/test/category.factory";
import { testId } from "@/test/test-id";
import { buildTemplate } from "../test/template.factory.ts";
import { hasArchived, movementFrom, templateInput } from "./template-content.ts";

const TODAY = "2026-12-22";
const due = buildTemplate({ repeatMonths: 1, nextDate: "2026-12-20", anchorDay: 20, note: "Plan" });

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

test("si falta una semana, cumple la fecha que viene, con el día en que se registra", () => {
  const soon = buildTemplate({ repeatMonths: 1, nextDate: "2026-12-29", anchorDay: 29 });

  expect(movementFrom(soon, TODAY)).toMatchObject({
    date: "2026-12-22",
    templateDueDate: "2026-12-29",
  });
});

test("si falta más de una semana, registrarla no adelanta su fecha", () => {
  const later = buildTemplate({ repeatMonths: 1, nextDate: "2026-12-30", anchorDay: 30 });

  expect(movementFrom(later, TODAY)).not.toHaveProperty("templateDueDate");
});

test("lo cambiado al capturar gana, sin tocar la plantilla", () => {
  const changed = movementFrom(due, TODAY, { name: "Celular: recarga", cents: 9_900 });

  expect(changed).toMatchObject({ name: "Celular: recarga", cents: 9_900 });

  expect(due.name).toBe("Celular");
});

test("una transferencia manda su destino y no una categoría", () => {
  const transfer = buildTemplate({ type: "transfer", categoryId: null, toAccountId: testId(102) });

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

test.each([
  ["nada archivado", {}, {}, false],
  ["la cuenta archivada", { archived: true }, {}, true],
  ["la categoría archivada", {}, { archived: true }, true],
])("con %s, `hasArchived` lo nota", (_, account, category, expected) => {
  const references = [
    buildAccount({ id: testId(101), name: "Nómina", ...account }),
    buildCategory({ id: testId(201), name: "Servicios", ...category }),
  ];

  expect(hasArchived(due, references)).toBe(expected);
});
