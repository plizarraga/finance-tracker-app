import { monthLabel } from "contract";
import type { ReactNode } from "react";
import { useSearchParams } from "react-router";
import { Skeleton } from "@/components/ui/skeleton";
import { ClosableMonth } from "@/features/closings/components/ClosingEntry";
import { PeriodArrows } from "@/features/movements/components/PeriodArrows";
import { monthsBeside, readMonth } from "@/features/movements/utils/history";
import { UnsentNote } from "@/features/templates/outbox/components/UnsentNote";
import { BigTotal } from "@/shared/components/BigTotal";
import { Card } from "@/shared/components/Card";
import { EmptyState } from "@/shared/components/EmptyState";
import { Loading } from "@/shared/components/Loading";
import { LoadError } from "@/shared/components/LoadError";
import { Screen } from "@/shared/components/Screen";
import { SkeletonRows } from "@/shared/components/SkeletonRows";
import { useToday } from "@/shared/hooks/useToday";
import { monthName } from "@/shared/utils/dates";
import { formatMoney } from "@/shared/utils/money";
import { CategorySpendingList } from "./components/CategorySpendingList.tsx";
import { useMonthSpending } from "./hooks/useMonthSpending.ts";
import { compareMonth } from "./utils/compare-month.ts";

/** Cuánto se gastó en un mes y en qué. El mes vive en la dirección: `?mes=2026-12`. */
export function MonthPage() {
  const today = useToday();
  const [params, setParams] = useSearchParams();
  const month = readMonth(params.get("mes"), today);
  const { previous, next } = monthsBeside(month, today);
  /** Reemplaza la entrada del historial: volver sale de Mes en vez de recorrer los meses vistos. */
  const goTo = (to: string | undefined) =>
    to ? () => setParams({ mes: to }, { replace: true }) : undefined;

  return (
    <div data-width="month" className="contents">
      <Screen
        title={monthLabel(month)}
        action={
          // Con fondo, los botones se alinean con la orilla de las cards.
          <div className="mr-1">
            <PeriodArrows unit="Mes" onPrevious={goTo(previous)} onNext={goTo(next)} />
          </div>
        }
      >
        <UnsentNote />
        <MonthSummary month={month} today={today} />
      </Screen>
    </div>
  );
}

function MonthSummary({ month, today }: { month: string; today: string }) {
  const { data, error, isRetrying, onRetry } = useMonthSpending(month);
  if (error) return <LoadError error={error} isRetrying={isRetrying} onRetry={onRetry} />;
  if (!data) return <SummarySkeleton />;

  const closing = <ClosableMonth month={month} />;
  if (data.isEmpty) {
    return (
      <>
        <EmptyState title={`Sin gastos ni ingresos en ${monthName(month).toLowerCase()}`}>
          Aquí vas a ver cuánto gastaste y en qué.
        </EmptyState>
        {closing}
      </>
    );
  }
  const { average, spentCents, incomeCents, adjustments, categories } = data;
  const { phrase, detail } = compareMonth({ month, today, cents: spentCents, average });
  return (
    <>
      <div aria-live="polite" className="px-2 pt-5">
        <BigTotal cents={spentCents} />
        <p className="mt-1.5 text-lg leading-[1.35] text-foreground">{phrase}</p>
        <p className="mt-1 text-[15px] text-muted-foreground">{detail}</p>
      </div>
      <Card as="dl" className="mt-6">
        <Figure label="Ingresos">
          {incomeCents > 0 ? (
            <span className="text-income">+{formatMoney(incomeCents)}</span>
          ) : (
            formatMoney(0)
          )}
        </Figure>
        <Figure label={month === today.slice(0, 7) ? "Balance hasta hoy" : "Balance"}>
          {formatMoney(incomeCents - spentCents)}
        </Figure>
      </Card>
      {adjustments.count > 0 && (
        <p className="mt-2 px-2 text-sm text-muted-foreground">
          Aparte hubo {adjustments.count} {adjustments.count === 1 ? "ajuste" : "ajustes"} por{" "}
          {formatMoney(adjustments.cents)}. No cuentan como gasto ni como ingreso.
        </p>
      )}
      {closing}
      {categories.length > 0 && <CategorySpendingList month={month} categories={categories} />}
    </>
  );
}

const Figure = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex min-h-14 items-center justify-between gap-4">
    <dt>{label}</dt>
    <dd className="font-medium whitespace-nowrap">{children}</dd>
  </div>
);

function SummarySkeleton() {
  return (
    <Loading label="Cargando el mes">
      <div className="px-2 pt-5">
        <div className="flex h-[53px] items-center">
          <Skeleton className="h-9 w-48" />
        </div>
        <div className="mt-1.5 flex h-[25px] items-center">
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
        <div className="mt-1 flex h-[23px] items-center">
          <Skeleton className="h-3 w-80 max-w-full" />
        </div>
      </div>
      <SkeletonRows count={2} className="mt-6" />
      <SkeletonRows count={6} detail className="mt-14" />
    </Loading>
  );
}
