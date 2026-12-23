import { useLocation } from "react-router";
import { LoadError } from "@/shared/components/LoadError";
import { UnsentNote } from "@/features/templates/outbox/components/UnsentNote";
import { monthsBeside } from "../utils/history.ts";
import { PeriodArrows } from "../components/PeriodArrows.tsx";
import { PeriodSwitch } from "./components/PeriodSwitch.tsx";
import { SearchField } from "./components/SearchField.tsx";
import { ExportButtons } from "./components/ExportButtons.tsx";
import { TableResults, TableSkeleton } from "./components/TableResults.tsx";
import { TableSummary } from "./components/TableSummary.tsx";
import { useSettledResults } from "./hooks/useResults.ts";
import { useSearch } from "./hooks/useSearch.ts";
import { searchPath, withYear, yearOf, yearsBeside } from "./search-state.ts";

const TITLE = "Movimientos";

/** Movimientos en la computadora: el total, y la tabla del mes o del año, que se acota buscando. */
export function MovementTablePage() {
  const { pathname } = useLocation();
  const { today, search, change, text, label, onSearch } = useSearch(pathname);
  const { shown, isReady, error, isRetrying, onRetry } = useSettledResults({ search, label });
  const isYear = search.view === "year";
  const months = monthsBeside(search.month, today);
  const years = yearsBeside(yearOf(search), today);
  const toMonth = (month: string | undefined) => month && (() => change({ month }));
  const toYear = (year: number | undefined) =>
    year && (() => change(withYear(search, year, today)));

  return (
    <div data-width="table">
      <title>{`${TITLE} · Finanzas`}</title>
      <h1 className="sr-only">{TITLE}</h1>
      {/* El periodo flota a la derecha: el resumen usa todo el ancho y no se parte. */}
      <div className="relative">
        <TableSummary shown={shown} hasFailed={Boolean(error)} />
        <div className="absolute top-0 right-0 flex items-center gap-4">
          <PeriodSwitch search={search} onChange={(view) => change({ view })} className="w-64" />
          <PeriodArrows
            unit={isYear ? "Año" : "Mes"}
            onPrevious={(isYear ? toYear(years.previous) : toMonth(months.previous)) || undefined}
            onNext={(isYear ? toYear(years.next) : toMonth(months.next)) || undefined}
          />
        </div>
      </div>
      <UnsentNote />
      <div className="mt-4 mb-3 flex items-start gap-4">
        {/* Ancho fijo: la etiqueta de la descarga cambia con lo que se escribe. */}
        <div className="flex w-2/5 shrink-0">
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
