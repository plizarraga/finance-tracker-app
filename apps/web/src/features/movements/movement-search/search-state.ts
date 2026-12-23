import { addDays, type MovementFilters, searchWords } from "contract";
import { SEARCH_PATH } from "../movement-paths.ts";

/** El histórico empieza en enero de este año. */
export const FIRST_YEAR = 2024;

/** Lo más largo que acepta la API en `q`. */
export const MAX_TEXT = 100;

/** Todo el estado de Buscar. Vive en la dirección: `?q=uber&mes=2026-12&ver=anio`. */
export type Search = {
  text: string;
  /** Si está, manda sobre el texto. La cuenta también. */
  categoryId: string | undefined;
  accountId: string | undefined;
  /** `YYYY-MM`. En la vista del año dice qué año es, y a qué mes se vuelve. */
  month: string;
  view: "month" | "year";
};

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function readSearch(params: URLSearchParams, today: string): Search {
  const current = today.slice(0, 7);
  const month = params.get("mes") ?? "";
  const inHistory = MONTH.test(month) && month >= `${FIRST_YEAR}-01` && month <= current;
  const idIn = (name: string) => {
    const id = params.get(name) ?? "";
    return UUID.test(id) ? id : undefined;
  };
  const categoryId = idIn("categoria");
  const accountId = categoryId ? undefined : idIn("cuenta");
  return {
    text: categoryId || accountId ? "" : (params.get("q") ?? "").slice(0, MAX_TEXT),
    categoryId,
    accountId,
    month: inHistory ? month : current,
    view: params.get("ver") === "anio" ? "year" : "month",
  };
}

export function searchPath({ text, categoryId, accountId, month, view }: Search): string {
  const params = new URLSearchParams();
  if (categoryId) params.set("categoria", categoryId);
  else if (accountId) params.set("cuenta", accountId);
  else if (text) params.set("q", text);
  params.set("mes", month);
  if (view === "year") params.set("ver", "anio");
  return `${SEARCH_PATH}?${params}`;
}

/** Con puros signos o emojis la API entendería «sin búsqueda» y sumaría todo: aquí cuenta como vacío. */
export const hasQuery = ({ text, categoryId, accountId }: Search): boolean =>
  Boolean(categoryId ?? accountId) || searchWords(text).length > 0;

export const yearOf = (search: Search): number => Number(search.month.slice(0, 4));

/** El mismo mes de otro año, o el actual si ese todavía no llega. */
export function withYear(search: Search, year: number, today: string): Search {
  const month = `${year}${search.month.slice(4)}`;
  const current = today.slice(0, 7);
  return { ...search, month: month > current ? current : month, view: "year" };
}

export function filtersOf(search: Search): MovementFilters {
  const { text, categoryId, accountId, month, view } = search;
  const year = yearOf(search);
  const period =
    view === "year"
      ? { from: `${year}-01-01`, to: `${year}-12-31` }
      : { from: `${month}-01`, to: lastDayOf(month) };
  if (categoryId) return { categoryId, ...period };
  if (accountId) return { accountId, ...period };
  return { q: text, ...period };
}

/** El día 28 más cuatro siempre cae en el mes siguiente; de su día 1 se resta uno. */
const lastDayOf = (month: string) => addDays(`${addDays(`${month}-28`, 4).slice(0, 7)}-01`, -1);
