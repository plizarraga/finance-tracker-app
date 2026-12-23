import { ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { UnsentNote } from "@/features/templates/outbox/components/UnsentNote";
import { useGoBack } from "@/shared/hooks/useGoBack";
import { MOVEMENTS_PATH, SEARCH_PATH } from "../movement-paths.ts";
import { PeriodPicker } from "../components/PeriodPicker.tsx";
import { CategoryList } from "./components/CategoryList.tsx";
import { SearchField } from "./components/SearchField.tsx";
import { SearchResults } from "./components/SearchResults.tsx";
import { useSearch } from "./hooks/useSearch.ts";
import { hasQuery, withYear } from "./search-state.ts";

const TITLE = "Buscar y sumar";

export function MovementSearchPage() {
  const goBack = useGoBack(MOVEMENTS_PATH);
  const { today, search, change, text, label, onSearch } = useSearch(SEARCH_PATH);
  const isSearching = hasQuery(search);

  return (
    <>
      <title>{`${TITLE} · Finanzas`}</title>
      <h1 className="sr-only">{TITLE}</h1>
      <div className="flex items-center gap-1">
        <Button variant="icon" className="-ml-3" aria-label="Volver" onClick={goBack}>
          <ChevronLeft aria-hidden strokeWidth={1.8} />
        </Button>
        <div className="min-w-0 flex-1">
          <SearchField value={text} focusOnOpen={!isSearching} onSearch={onSearch} />
        </div>
      </div>
      <UnsentNote />
      {isSearching ? (
        <>
          <div className="mt-4">
            <PeriodPicker
              today={today}
              month={search.month}
              isYear={search.view === "year"}
              onMonth={(month) => change({ month, view: "month" })}
              onYear={(year) => change(withYear(search, year, today))}
            />
          </div>
          <SearchResults search={search} label={label} today={today} onChange={change} />
        </>
      ) : (
        <CategoryList search={search} today={today} />
      )}
    </>
  );
}
