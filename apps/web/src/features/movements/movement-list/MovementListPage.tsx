import { useInfiniteQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { Link } from "react-router";
import { CaptureCircle } from "@/features/templates/components/CaptureCircle";
import { UnsentNote } from "@/features/templates/outbox/components/UnsentNote";
import { ActionCircles } from "@/shared/components/ActionCircles";
import { Card } from "@/shared/components/Card";
import { EmptyState } from "@/shared/components/EmptyState";
import { Loading } from "@/shared/components/Loading";
import { LoadMore } from "@/shared/components/LoadMore";
import { LoadError } from "@/shared/components/LoadError";
import { Screen } from "@/shared/components/Screen";
import { SkeletonRows } from "@/shared/components/SkeletonRows";
import { useToday } from "@/shared/hooks/useToday";
import { combineQueries } from "@/shared/utils/combine-queries";
import { movementPagesQuery } from "../api/movements.queries.ts";
import { useNames } from "../api/useNames.ts";
import { MovementRow } from "../components/MovementRow.tsx";
import { MOVEMENTS_PATH, SEARCH_PATH } from "../movement-paths.ts";
import { SEARCH_HINT, SEARCH_LABEL } from "../search-hint.ts";

export function MovementListPage() {
  return (
    <Screen title="Movimientos">
      <Link
        to={SEARCH_PATH}
        aria-label={SEARCH_LABEL}
        className="mt-4 flex h-13 items-center gap-2.5 rounded-full bg-card px-[18px] text-muted-foreground transition-opacity active:opacity-55"
      >
        <Search aria-hidden className="size-5" strokeWidth={1.8} />
        {SEARCH_HINT}
      </Link>
      <ActionCircles>
        <CaptureCircle type="expense" returnTo={MOVEMENTS_PATH} isPrimary />
        <CaptureCircle type="income" returnTo={MOVEMENTS_PATH} />
        <CaptureCircle type="transfer" returnTo={MOVEMENTS_PATH} />
      </ActionCircles>
      <UnsentNote className="mt-3" />
      <Movements />
    </Screen>
  );
}

function Movements() {
  const today = useToday();
  const pages = useInfiniteQuery(movementPagesQuery());
  const { names, queries } = useNames();
  const { error, ...retry } = combineQueries([pages, ...queries]);

  if (error) return <LoadError error={error} {...retry} />;
  if (!pages.data || !names) {
    return (
      <Loading label="Cargando movimientos">
        <SkeletonRows count={7} detail icon className="mt-6" />
      </Loading>
    );
  }
  const movements = pages.data.pages.flatMap((page) => page.movements);
  if (movements.length === 0) {
    return <EmptyState title="Aún no hay movimientos">Aquí vas a ver lo que registres.</EmptyState>;
  }
  return (
    <>
      <Card as="ul" className="mt-6">
        {movements.map((movement) => (
          <MovementRow key={movement.id} movement={movement} names={names} today={today} />
        ))}
      </Card>
      <LoadMore query={pages} />
    </>
  );
}
