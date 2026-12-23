import { useInfiniteQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { useMemo } from "react";
import { Link } from "react-router";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/shared/components/EmptyState";
import { Loading } from "@/shared/components/Loading";
import { LoadError } from "@/shared/components/LoadError";
import { Screen } from "@/shared/components/Screen";
import { SkeletonRows } from "@/shared/components/SkeletonRows";
import { useToday } from "@/shared/hooks/useToday";
import { combineQueries } from "@/shared/utils/combine-queries";
import { dayLabel } from "@/shared/utils/dates";
import { movementPagesQuery } from "../api/movements.queries.ts";
import { useNames } from "../api/useNames.ts";
import { LoadMore } from "../components/LoadMore.tsx";
import { MovementRow } from "../components/MovementRow.tsx";
import { SEARCH_PATH } from "../movement-paths.ts";
import { groupByDay } from "./group-by-day.ts";

export function MovementListPage() {
  return (
    <Screen title="Movimientos">
      <Link
        to={SEARCH_PATH}
        className="mt-3 flex h-13 items-center gap-2.5 rounded-full border bg-card px-[18px] text-muted-foreground transition-opacity active:opacity-55"
      >
        <Search aria-hidden className="size-5" strokeWidth={1.8} />
        Buscar y sumar
      </Link>
      <MovementDays />
    </Screen>
  );
}

function MovementDays() {
  const today = useToday();
  const pages = useInfiniteQuery(movementPagesQuery());
  const { names, queries } = useNames();
  const { error, ...retry } = combineQueries([pages, ...queries]);
  const days = useMemo(
    () => groupByDay(pages.data?.pages.flatMap((page) => page.movements) ?? []),
    [pages.data],
  );

  if (error) return <LoadError error={error} {...retry} />;
  if (!pages.data || !names) return <DaysSkeleton />;
  if (days.length === 0) {
    return <EmptyState title="Aún no hay movimientos">Aquí vas a ver lo que registres.</EmptyState>;
  }
  return (
    <>
      {days.map(({ date, movements }) => (
        <section key={date} aria-labelledby={`dia-${date}`}>
          <h2 id={`dia-${date}`} className="mt-5 text-sm font-medium text-muted-foreground">
            {dayLabel(date, today)}
          </h2>
          <ul>
            {movements.map((movement) => (
              <MovementRow key={movement.id} movement={movement} names={names} />
            ))}
          </ul>
        </section>
      ))}
      <LoadMore query={pages} />
    </>
  );
}

function DaysSkeleton() {
  return (
    <Loading label="Cargando movimientos">
      {[3, 2, 2].map((count, i) => (
        <div key={i}>
          <div className="mt-5 flex h-5 items-center">
            <Skeleton className="h-2.5 w-9" />
          </div>
          <SkeletonRows count={count} detail />
        </div>
      ))}
    </Loading>
  );
}
