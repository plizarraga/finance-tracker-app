import { monthLabel, type MovementFilters, searchWords } from "contract";
import { SEARCH_PATH } from "../movement-paths.ts";
import { monthName } from "@/shared/utils/dates";
import { daysOf, readMonth, yearOf } from "../utils/history.ts";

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

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function readSearch(params: URLSearchParams, today: string): Search {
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
    month: readMonth(params.get("mes"), today),
    view: params.get("ver") === "anio" ? "year" : "month",
  };
}

/** `path` es la pantalla que busca: en la computadora la tabla se queda en su dirección. */
export function searchPath(
  { text, categoryId, accountId, month, view }: Search,
  path = SEARCH_PATH,
): string {
  const params = new URLSearchParams();
  if (categoryId) params.set("categoria", categoryId);
  else if (accountId) params.set("cuenta", accountId);
  else if (text) params.set("q", text);
  params.set("mes", month);
  if (view === "year") params.set("ver", "anio");
  return `${path}?${params}`;
}

/** Con puros signos o emojis la API entendería «sin búsqueda» y sumaría todo: aquí cuenta como vacío. */
export const hasQuery = ({ text, categoryId, accountId }: Search): boolean =>
  Boolean(categoryId ?? accountId) || searchWords(text).length > 0;

/** Lo que sigue a «en»: «diciembre» o «2026». */
export const periodOf = (search: Search): string =>
  search.view === "year" ? String(yearOf(search.month)) : monthName(search.month).toLowerCase();

/** El mismo mes de otro año, o el actual si ese todavía no llega. */
export function withYear(search: Search, year: number, today: string): Search {
  const month = `${year}${search.month.slice(4)}`;
  const current = today.slice(0, 7);
  return { ...search, month: month > current ? current : month, view: "year" };
}

export function filtersOf(search: Search): MovementFilters {
  const { text, categoryId, accountId, month, view } = search;
  const year = yearOf(search.month);
  const period = view === "year" ? { from: `${year}-01-01`, to: `${year}-12-31` } : daysOf(month);
  if (categoryId) return { categoryId, ...period };
  if (accountId) return { accountId, ...period };
  return hasQuery(search) ? { q: text, ...period } : period;
}

/** Una descarga: lo que dice su botón y cómo se llama el archivo. */
export type ExportFile = { label: string; fileName: string };

/** `today` queda en el nombre: el historial sigue creciendo. */
export const historyExport = (today: string): ExportFile => ({
  label: "Descargar todo el historial",
  fileName: `movimientos-historial-al-${today}.csv`,
});

/** `label` es lo buscado, como se lee. */
export function exportOf(search: Search, label: string | undefined): ExportFile {
  const isYear = search.view === "year";
  const period = isYear ? String(yearOf(search.month)) : monthLabel(search.month).toLowerCase();
  const parts = [
    "movimientos",
    // El número del mes mantiene los archivos en orden.
    isYear ? `${period}-completo` : `${search.month}-${monthName(search.month).toLowerCase()}`,
  ];
  if (!hasQuery(search)) {
    return { label: `Descargar ${period}`, fileName: `${parts.join("-")}.csv` };
  }
  // La búsqueda acepta letras de cualquier alfabeto; el nombre del archivo, solo estas.
  const slug =
    searchWords(label ?? "")
      .join(" ")
      .match(/[a-z0-9]+/g)
      ?.join("-") ?? "busqueda";
  return {
    label: `Descargar ${label ? `«${label}»` : "lo encontrado"} en ${period}`,
    fileName: `${[...parts, slug].join("-")}.csv`,
  };
}
