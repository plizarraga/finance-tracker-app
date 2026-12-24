import { Button } from "@/components/ui/button";
import { Card } from "@/shared/components/Card";
import { Loading } from "@/shared/components/Loading";
import { LoadMore } from "@/shared/components/LoadMore";
import { LoadError } from "@/shared/components/LoadError";
import { SkeletonRows } from "@/shared/components/SkeletonRows";
import { formatMoney } from "@/shared/utils/money";
import { MovementRow } from "../../components/MovementRow.tsx";
import { FIRST_YEAR, yearOf } from "../../utils/history.ts";
import { periodOf, type Search, searchPath, withYear } from "../search-state.ts";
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
  const isYear = search.view === "year";
  const period = periodOf(search);
  const summary = summarize(totals.data ?? [], period);

  if (!summary) {
    const wider = yearOf(search.month) - (isYear ? 1 : 0);
    return (
      <>
        <NoMatches label={label} period={period} />
        {wider >= FIRST_YEAR && (
          <Button
            variant="primary"
            className="mt-4"
            onClick={() => onChange(withYear(search, wider, today))}
          >
            Buscar en todo {wider}
          </Button>
        )}
      </>
    );
  }

  return (
    <>
      <SummaryText summary={summary} />
      {isYear ? (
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
