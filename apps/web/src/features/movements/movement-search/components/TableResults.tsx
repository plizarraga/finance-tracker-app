import { Skeleton } from "@/components/ui/skeleton";
import { Card } from "@/shared/components/Card";
import { EmptyState } from "@/shared/components/EmptyState";
import { Loading } from "@/shared/components/Loading";
import { LoadMore } from "@/shared/components/LoadMore";
import { type Asked, useResults } from "../hooks/useResults.ts";
import { hasQuery, periodOf } from "../search-state.ts";
import { monthsOf, summarize } from "../summary.ts";
import { MonthTable } from "./MonthTable.tsx";
import { MovementTable } from "./MovementTable.tsx";
import { NoMatches } from "./NoMatches.tsx";

type Props = Asked & {
  /** La pantalla que busca: el año enlaza a sus meses ahí mismo. */
  path: string;
};

/** El detalle de lo que suma el total: los movimientos del mes o los meses del año. */
export function TableResults({ search, label, path }: Props) {
  const { totals, months, pages, names } = useResults(search);
  const period = periodOf(search);
  const summary = summarize(totals.data ?? [], period);

  if (!summary) {
    return hasQuery(search) ? (
      <NoMatches label={label} period={period} />
    ) : (
      <EmptyState title={`Sin movimientos en ${period}`}>
        Aquí vas a ver lo que registres.
      </EmptyState>
    );
  }
  if (search.view === "year") {
    return (
      <MonthTable
        search={search}
        path={path}
        months={monthsOf(months.data ?? [], summary.type)}
        period={period}
      />
    );
  }
  return (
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
  );
}

const ROWS = 8;

export function TableSkeleton() {
  return (
    <Loading label="Buscando">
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
