import { useLocation } from "react-router";
import { LoadError } from "@/shared/components/LoadError";
import { PeriodHeader } from "../components/PeriodHeader.tsx";
import { SearchField } from "./components/SearchField.tsx";
import { ExportButtons } from "./components/ExportButtons.tsx";
import { TableResults, TableSkeleton } from "./components/TableResults.tsx";
import { TableSummary } from "./components/TableSummary.tsx";
import { useSettledResults } from "./hooks/useResults.ts";
import { useSearch } from "./hooks/useSearch.ts";
import { searchPath, withYear } from "./search-state.ts";

const TITLE = "Movimientos";

/** Movimientos en la computadora: el total, y la tabla del mes o del año, que se acota buscando. */
export function MovementTablePage() {
  const { pathname } = useLocation();
  const { today, search, change, text, label, onSearch } = useSearch(pathname);
  const { shown, isReady, error, isRetrying, onRetry } = useSettledResults({ search, label });

  return (
    <div data-wide>
      <title>{`${TITLE} · Finanzas`}</title>
      <h1 className="sr-only">{TITLE}</h1>
      <PeriodHeader
        period={{
          today,
          month: search.month,
          isYear: search.view === "year",
          onMonth: (month) => change({ month, view: "month" }),
          onYear: (year) => change(withYear(search, year, today)),
        }}
      >
        {!error && <TableSummary shown={shown} />}
      </PeriodHeader>
      <div className="mt-4 mb-3 flex items-start gap-4">
        {/* Ancho fijo: la etiqueta de la descarga cambia con lo que se escribe. */}
        <div className="w-2/5 shrink-0">
          <SearchField value={text} focusOnOpen={false} onSearch={onSearch} />
        </div>
        {shown && !error && <ExportButtons key={searchPath(shown.search)} {...shown} />}
      </div>
      {error ? (
        <div className="max-w-sm">
          <LoadError error={error} isRetrying={isRetrying} onRetry={onRetry} />
        </div>
      ) : shown ? (
        <div aria-busy={!isReady}>
          <TableResults {...shown} path={pathname} />
        </div>
      ) : (
        <TableSkeleton />
      )}
    </div>
  );
}
