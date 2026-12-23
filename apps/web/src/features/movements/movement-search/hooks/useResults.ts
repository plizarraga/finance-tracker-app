import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { combineQueries } from "@/shared/utils/combine-queries";
import { movementPagesQuery, movementTotalsQuery } from "../../api/movements.queries.ts";
import { useNames } from "../../api/useNames.ts";
import { filtersOf, type Search } from "../search-state.ts";

/** Lo que pide una búsqueda: su suma y su detalle, que es la lista del mes o los meses del año. */
export function useResults(search: Search) {
  const filters = filtersOf(search);
  const isYear = search.view === "year";
  const totals = useQuery(movementTotalsQuery(filters));
  const months = useQuery({ ...movementTotalsQuery(filters, "month"), enabled: isYear });
  const pages = useInfiniteQuery({ ...movementPagesQuery(filters), enabled: !isYear });
  const { names, queries } = useNames();
  const detail = isYear ? [months] : [pages, ...queries];
  return {
    totals,
    months,
    pages,
    names,
    isReady: [totals, ...detail].every((query) => query.data !== undefined),
    ...combineQueries([totals, ...detail]),
  };
}

/** `label` es lo buscado, como se lee: el texto o el nombre de la categoría o la cuenta. */
export type Asked = { search: Search; label: string | undefined };

/**
 * Qué búsqueda enseñar. Mientras llega la nueva se queda la anterior completa: su frase y su lista van juntas. Sin
 * `shown` todavía no ha llegado ninguna.
 */
export function useSettledResults({ search, label }: Asked) {
  const { isReady, error, isRetrying, onRetry } = useResults(search);
  const [settled, setSettled] = useState<Asked>();
  if (isReady && (settled?.search !== search || settled.label !== label)) {
    setSettled({ search, label });
  }
  const shown = isReady ? { search, label } : settled;
  return { shown, isReady, error, isRetrying, onRetry };
}
