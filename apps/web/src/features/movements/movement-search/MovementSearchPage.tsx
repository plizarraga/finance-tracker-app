import { useQuery } from "@tanstack/react-query";
import { ChevronLeft } from "lucide-react";
import { useMemo } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { Button } from "@/components/ui/button";
import { categoriesQuery } from "@/features/categories/api/categories.queries";
import { useToday } from "@/shared/hooks/useToday";
import { MOVEMENTS_PATH } from "../movement-paths.ts";
import { CategoryList } from "./components/CategoryList.tsx";
import { PeriodSwitch } from "./components/PeriodSwitch.tsx";
import { SearchField } from "./components/SearchField.tsx";
import { SearchResults } from "./components/SearchResults.tsx";
import { hasQuery, readSearch, type Search, searchPath } from "./search-state.ts";

const TITLE = "Buscar y sumar";

export function MovementSearchPage() {
  const today = useToday();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const search = useMemo(() => readSearch(params, today), [params, today]);
  const categories = useQuery(categoriesQuery);
  const category = categories.data?.find(({ id }) => id === search.categoryId)?.name;
  const isSearching = hasQuery(search);

  /** Ajustar la búsqueda reemplaza la entrada del historial; abrir una categoría o un mes la agrega. */
  const change = (next: Partial<Search>) =>
    void navigate(searchPath({ ...search, ...next }), { replace: true });

  function goBack() {
    // Quien llegó por un enlace no tiene a dónde volver dentro de la app.
    const { idx } = (window.history.state ?? {}) as { idx?: number };
    if (idx) void navigate(-1);
    else void navigate(MOVEMENTS_PATH, { replace: true });
  }

  return (
    <>
      <title>{`${TITLE} · Finanzas`}</title>
      <h1 className="sr-only">{TITLE}</h1>
      <div className="flex items-center gap-1">
        <Button variant="icon" className="-ml-4" aria-label="Volver" onClick={goBack}>
          <ChevronLeft aria-hidden strokeWidth={1.8} />
        </Button>
        <SearchField
          value={search.categoryId ? (category ?? "") : search.text}
          focusOnOpen={!isSearching}
          onSearch={(text) => change({ text, categoryId: undefined })}
        />
      </div>
      {isSearching ? (
        <>
          <PeriodSwitch search={search} onChange={(view) => change({ view })} />
          <SearchResults
            search={search}
            label={search.categoryId ? category : search.text.trim()}
            today={today}
            onChange={change}
          />
        </>
      ) : (
        <CategoryList search={search} today={today} />
      )}
    </>
  );
}
