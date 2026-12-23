import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { BigTotal } from "@/shared/components/BigTotal";
import { Card } from "@/shared/components/Card";
import { Loading } from "@/shared/components/Loading";
import { LoadMore } from "@/shared/components/LoadMore";
import { LoadError } from "@/shared/components/LoadError";
import { SkeletonRows } from "@/shared/components/SkeletonRows";
import { combineQueries } from "@/shared/utils/combine-queries";
import { monthName } from "@/shared/utils/dates";
import { formatMoney } from "@/shared/utils/money";
import { movementPagesQuery, movementTotalsQuery } from "../../api/movements.queries.ts";
import { useNames } from "../../api/useNames.ts";
import { MovementRow } from "../../components/MovementRow.tsx";
import { FIRST_YEAR } from "../../utils/history.ts";
import { filtersOf, type Search, searchPath, withYear, yearOf } from "../search-state.ts";
import { monthsOf, summarize } from "../summary.ts";
import { LinkRow } from "./LinkRow.tsx";

/** Lo que pide una búsqueda: su suma y su detalle, que es la lista del mes o los meses del año. */
function useResults(search: Search) {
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

type Props = {
  search: Search;
  /** Lo buscado, como se lee: el texto o el nombre de la categoría o la cuenta. */
  label: string | undefined;
  today: string;
  onChange: (next: Search) => void;
};

export function SearchResults(props: Props) {
  const next = useResults(props.search);
  // Mientras llega la búsqueda nueva se queda la anterior completa: su frase y su lista van juntas.
  const [settled, setSettled] = useState<Props>();
  if (next.isReady && (settled?.search !== props.search || settled.label !== props.label)) {
    setSettled(props);
  }

  if (next.error) {
    const { error, isRetrying, onRetry } = next;
    return <LoadError error={error} isRetrying={isRetrying} onRetry={onRetry} />;
  }
  const shown = next.isReady ? props : settled;
  if (!shown) return <ResultsSkeleton />;
  return (
    <div aria-busy={!next.isReady}>
      <Results {...shown} onChange={props.onChange} />
    </div>
  );
}

function Results({ search, label, today, onChange }: Props) {
  const { totals, months, pages, names } = useResults(search);
  const year = yearOf(search);
  const isYear = search.view === "year";
  const period = isYear ? String(year) : monthName(search.month).toLowerCase();
  const summary = summarize(totals.data ?? [], period);
  const goToYear = (to: number) => onChange(withYear(search, to, today));
  const currentYear = Number(today.slice(0, 4));

  if (!summary) {
    const wider = isYear ? year - 1 : year;
    return (
      <>
        <p role="status" className="mt-7 px-2 text-secondary-foreground wrap-anywhere">
          Nada coincide{label && ` con «${label}»`} en {period}.
        </p>
        {wider >= FIRST_YEAR && (
          <Button variant="primary" className="mt-5" onClick={() => goToYear(wider)}>
            Buscar en todo {wider}
          </Button>
        )}
        {isYear && year < currentYear && (
          <div className="flex justify-center py-3">
            <Button variant="text" onClick={() => goToYear(year + 1)}>
              Ver {year + 1}
            </Button>
          </div>
        )}
      </>
    );
  }

  return (
    <>
      <div aria-live="polite" className="px-2 pt-7 pb-5">
        <BigTotal cents={summary.cents} />
        <p className="mt-1.5 leading-[1.35] text-secondary-foreground">{summary.phrase}</p>
        {summary.others && (
          <p className="mt-1 text-[15px] text-muted-foreground">{summary.others}</p>
        )}
      </div>
      {isYear ? (
        <>
          <Card as="ul">
            {monthsOf(months.data ?? [], summary.type).map(({ month, name, count, cents }) => (
              <LinkRow
                key={month}
                to={searchPath({ ...search, month, view: "month" })}
                title={name}
                detail={count}
              >
                {formatMoney(cents)}
              </LinkRow>
            ))}
          </Card>
          <div className="flex justify-center gap-2 py-3">
            {[year - 1, year + 1]
              .filter((other) => other >= FIRST_YEAR && other <= currentYear)
              .map((other) => (
                <Button key={other} variant="text" onClick={() => goToYear(other)}>
                  Ver {other}
                </Button>
              ))}
          </div>
        </>
      ) : (
        <>
          <Card as="ul">
            {names &&
              pages.data?.pages
                .flatMap((page) => page.movements)
                .map((movement) => (
                  <MovementRow key={movement.id} movement={movement} names={names} today={today} />
                ))}
          </Card>
          <LoadMore query={pages} />
        </>
      )}
    </>
  );
}

function ResultsSkeleton() {
  return (
    <Loading label="Buscando">
      <div className="px-2 pt-7 pb-5">
        <div className="flex h-[53px] items-center">
          <Skeleton className="h-9 w-48" />
        </div>
        <div className="mt-1.5 flex h-[23px] items-center">
          <Skeleton className="h-3.5 w-72 max-w-full" />
        </div>
      </div>
      <SkeletonRows count={5} detail icon />
    </Loading>
  );
}
