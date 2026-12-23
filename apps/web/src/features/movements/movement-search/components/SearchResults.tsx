import { Button } from "@/components/ui/button";
import { Card } from "@/shared/components/Card";
import { Loading } from "@/shared/components/Loading";
import { LoadMore } from "@/shared/components/LoadMore";
import { LoadError } from "@/shared/components/LoadError";
import { SkeletonRows } from "@/shared/components/SkeletonRows";
import { monthName } from "@/shared/utils/dates";
import { formatMoney } from "@/shared/utils/money";
import { MovementRow } from "../../components/MovementRow.tsx";
import { FIRST_YEAR } from "../../utils/history.ts";
import { type Search, searchPath, withYear, yearOf } from "../search-state.ts";
import { monthsOf, summarize } from "../summary.ts";
import { type Asked, useResults, useSettledResults } from "../hooks/useResults.ts";
import { LinkRow } from "./LinkRow.tsx";
import { NoMatches } from "./NoMatches.tsx";
import { SummarySkeleton, SummaryText } from "./SummaryText.tsx";

type Props = Asked & { today: string; onChange: (next: Search) => void };

export function SearchResults({ search, label, today, onChange }: Props) {
  const { shown, isReady, error, isRetrying, onRetry } = useSettledResults({ search, label });
  if (error) return <LoadError error={error} isRetrying={isRetrying} onRetry={onRetry} />;
  if (!shown) return <ResultsSkeleton />;
  return (
    <div aria-busy={!isReady}>
      <Results {...shown} today={today} onChange={onChange} />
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
        <NoMatches label={label} period={period} />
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
      <SummaryText summary={summary} />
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
      <SummarySkeleton />
      <SkeletonRows count={5} detail icon />
    </Loading>
  );
}
