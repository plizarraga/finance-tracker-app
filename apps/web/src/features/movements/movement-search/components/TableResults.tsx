import { Skeleton } from "@/components/ui/skeleton";
import { Card } from "@/shared/components/Card";
import { EmptyState } from "@/shared/components/EmptyState";
import { Loading } from "@/shared/components/Loading";
import { LoadError } from "@/shared/components/LoadError";
import { LoadMore } from "@/shared/components/LoadMore";
import { monthName } from "@/shared/utils/dates";
import { type Asked, useResults, useSettledResults } from "../hooks/useResults.ts";
import { hasQuery, searchPath, yearOf } from "../search-state.ts";
import { monthsOf, summarize } from "../summary.ts";
import { ExportButtons } from "./ExportButtons.tsx";
import { MonthTable } from "./MonthTable.tsx";
import { MovementTable } from "./MovementTable.tsx";
import { NoMatches } from "./NoMatches.tsx";
import { SummarySkeleton, SummaryText } from "./SummaryText.tsx";

type Props = Asked & {
  /** La pantalla que busca: el año enlaza a sus meses ahí mismo. */
  path: string;
};

export function TableResults({ search, label, path }: Props) {
  const { shown, isReady, error, isRetrying, onRetry } = useSettledResults({ search, label });
  if (error) return <LoadError error={error} isRetrying={isRetrying} onRetry={onRetry} />;
  if (!shown) return <TableSkeleton />;
  return (
    <div aria-busy={!isReady}>
      <Results {...shown} path={path} />
    </div>
  );
}

function Results({ search, label, path }: Props) {
  const { totals, months, pages, names } = useResults(search);
  const isYear = search.view === "year";
  const period = isYear ? String(yearOf(search)) : monthName(search.month).toLowerCase();
  const summary = summarize(totals.data ?? [], period);
  // Se descarga lo que está a la vista, no lo que apenas se está buscando. La llave quita la falla de otra descarga.
  const download = (
    <ExportButtons key={searchPath(search)} search={search} label={label} isEmpty={!summary} />
  );

  if (!summary) {
    return (
      <>
        {hasQuery(search) ? (
          <NoMatches label={label} period={period} />
        ) : (
          <EmptyState title={`Sin movimientos en ${period}`}>
            Aquí vas a ver lo que registres.
          </EmptyState>
        )}
        <div className="mt-5 flex">{download}</div>
      </>
    );
  }
  return (
    <>
      <div className="flex items-end justify-between gap-6">
        <SummaryText summary={summary} />
        <div className="pb-5">{download}</div>
      </div>
      {isYear ? (
        <MonthTable
          search={search}
          path={path}
          months={monthsOf(months.data ?? [], summary.type)}
          period={period}
        />
      ) : (
        <>
          {names && pages.data && (
            <MovementTable
              movements={pages.data.pages.flatMap((page) => page.movements)}
              names={names}
              period={period}
            />
          )}
          <LoadMore query={pages} />
        </>
      )}
    </>
  );
}

const ROWS = 8;

function TableSkeleton() {
  return (
    <Loading label="Buscando">
      <SummarySkeleton />
      <Card>
        <div className="h-12" />
        {Array.from({ length: ROWS }, (_, row) => (
          <div key={row} className="flex h-16 items-center gap-4">
            <Skeleton className="h-3 w-12" />
            <Skeleton className="ml-6 size-[46px] rounded-full" />
            <Skeleton className="h-3.5 w-40" />
            <Skeleton className="ml-auto h-3.5 w-19" />
          </div>
        ))}
      </Card>
    </Loading>
  );
}
