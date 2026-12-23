import { useLocation } from "react-router";
import { UnsentNote } from "@/features/templates/outbox/components/UnsentNote";
import { monthsBeside } from "../utils/history.ts";
import { PeriodArrows } from "../components/PeriodArrows.tsx";
import { PeriodSwitch } from "./components/PeriodSwitch.tsx";
import { SearchField } from "./components/SearchField.tsx";
import { TableResults } from "./components/TableResults.tsx";
import { useSearch } from "./hooks/useSearch.ts";
import { withYear, yearOf, yearsBeside } from "./search-state.ts";

const TITLE = "Movimientos";

/** Movimientos en la computadora: una tabla del mes o del año, que se acota buscando. */
export function MovementTablePage() {
  const { pathname } = useLocation();
  const { today, search, change, text, label, onSearch } = useSearch(pathname);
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
      <div className="flex items-center gap-4">
        <div className="flex max-w-[460px] flex-1">
          <SearchField value={text} focusOnOpen={false} onSearch={onSearch} />
        </div>
        <PeriodSwitch
          search={search}
          onChange={(view) => change({ view })}
          className="ml-auto w-64"
        />
        <PeriodArrows
          unit={isYear ? "Año" : "Mes"}
          onPrevious={(isYear ? toYear(years.previous) : toMonth(months.previous)) || undefined}
          onNext={(isYear ? toYear(years.next) : toMonth(months.next)) || undefined}
        />
      </div>
      <UnsentNote className="mt-3" />
      <TableResults search={search} label={label} path={pathname} />
    </div>
  );
}
