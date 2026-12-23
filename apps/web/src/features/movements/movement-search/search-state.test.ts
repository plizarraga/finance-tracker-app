import { expect, test } from "vite-plus/test";
import { testId } from "@/test/test-id";
import {
  filtersOf,
  hasQuery,
  readSearch,
  searchPath,
  type Search,
  withYear,
} from "./search-state.ts";

const TODAY = "2026-12-22";
const read = (query: string) => readSearch(new URLSearchParams(query), TODAY);
const base: Search = {
  text: "",
  categoryId: undefined,
  accountId: undefined,
  month: "2026-12",
  view: "month",
};

test("sin nada en la dirección empieza vacía y en el mes actual", () => {
  expect(read("")).toEqual(base);
  expect(hasQuery(read(""))).toBe(false);
});

test.each<Search>([
  { ...base, text: "café & té", month: "2025-03" },
  { ...base, text: "uber", view: "year" },
  { ...base, categoryId: testId(7), month: "2024-01" },
  { ...base, accountId: testId(8), view: "year" },
])("lo que se escribe en la dirección se lee igual: %o", (search) => {
  const url = new URL(searchPath(search), "https://app.example");
  expect(url.pathname).toBe("/movimientos/buscar");
  expect(readSearch(url.searchParams, TODAY)).toEqual(search);
});

test("el mes queda escrito aunque sea el actual, para que el enlace no cambie el mes que viene", () => {
  expect(searchPath({ ...base, text: "uber" })).toContain("mes=2026-12");
});

test.each(["2027-01", "2023-12", "2026-13", "diciembre", ""])(
  "con un mes fuera del histórico («%s») usa el actual",
  (month) => {
    expect(read(`q=uber&mes=${month}`).month).toBe("2026-12");
  },
);

test("la categoría gana sobre el texto, y una que no es un id se ignora", () => {
  expect(read(`q=uber&categoria=${testId(7)}`)).toMatchObject({ text: "", categoryId: testId(7) });
  expect(read("q=uber&categoria=x")).toMatchObject({ text: "uber", categoryId: undefined });
});

test("la cuenta gana sobre el texto, y una que no es un id se ignora", () => {
  expect(read(`q=uber&cuenta=${testId(8)}`)).toMatchObject({ text: "", accountId: testId(8) });
  expect(read("q=uber&cuenta=x")).toMatchObject({ text: "uber", accountId: undefined });
});

test("una cuenta sola ya es una búsqueda, y filtra solo por ella", () => {
  const search: Search = { ...base, accountId: testId(8) };
  expect(hasQuery(search)).toBe(true);
  expect(filtersOf(search)).toEqual({
    accountId: testId(8),
    from: "2026-12-01",
    to: "2026-12-31",
  });
});

test("el texto se corta en los 100 caracteres que admite la API", () => {
  expect(read(`q=${"a".repeat(150)}`).text).toHaveLength(100);
});

test.each(["", "   ", "¿?", "🍕 +"])("«%s» cuenta como sin texto", (text) => {
  expect(hasQuery({ ...base, text })).toBe(false);
});

test("los filtros cubren el mes o el año completos", () => {
  expect(filtersOf({ ...base, text: "uber", month: "2024-02" })).toEqual({
    q: "uber",
    from: "2024-02-01",
    to: "2024-02-29",
  });
  expect(filtersOf({ ...base, categoryId: testId(7), view: "year" })).toEqual({
    categoryId: testId(7),
    from: "2026-01-01",
    to: "2026-12-31",
  });
});

test("cambiar de año conserva el mes, sin pasar del actual", () => {
  const october: Search = { ...base, month: "2025-10", view: "year" };
  expect(withYear(october, 2024, TODAY)).toMatchObject({ month: "2024-10", view: "year" });
  expect(withYear(october, 2026, "2026-03-05").month).toBe("2026-03");
});
