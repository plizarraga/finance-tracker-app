import { Button } from "@/components/ui/button";
import { UnsentNote } from "@/features/templates/outbox/components/UnsentNote";
import { Screen } from "@/shared/components/Screen";
import { useGoBack } from "@/shared/hooks/useGoBack";
import { MOVEMENTS_PATH, SEARCH_PATH } from "../movement-paths.ts";
import { PeriodPicker } from "../components/PeriodPicker.tsx";
import { CategoryList } from "./components/CategoryList.tsx";
import { SearchField } from "./components/SearchField.tsx";
import { SearchResults } from "./components/SearchResults.tsx";
import { useSearch } from "./hooks/useSearch.ts";
import { hasQuery, withYear } from "./search-state.ts";

/** Buscar en el teléfono. El título y el campo van donde los tiene Movimientos: al tocarlo nada brinca. */
export function MovementSearchPage() {
  const goBack = useGoBack(MOVEMENTS_PATH);
  const { today, search, change, text, label, onSearch } = useSearch(SEARCH_PATH);
  const isSearching = hasQuery(search);

  return (
    <Screen
      title="Movimientos"
      // Con palabra: una equis aquí se confunde con la que borra lo escrito.
      action={
        <Button variant="text" onClick={goBack}>
          Cerrar
        </Button>
      }
    >
      <div className="mt-4">
        <SearchField value={text} focusOnOpen={!isSearching} onSearch={onSearch} />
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
    </Screen>
  );
}
