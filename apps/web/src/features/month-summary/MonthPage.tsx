import { monthLabel } from "contract";
import type { ReactNode } from "react";
import { useSearchParams } from "react-router";
import { Skeleton } from "@/components/ui/skeleton";
import { ClosableMonth } from "@/features/closings/components/ClosingEntry";
import { PeriodHeader } from "@/features/movements/components/PeriodHeader";
import { readMonth } from "@/features/movements/utils/history";
import { BigTotal } from "@/shared/components/BigTotal";
import { Card } from "@/shared/components/Card";
import { EmptyState } from "@/shared/components/EmptyState";
import { Loading } from "@/shared/components/Loading";
import { LoadError } from "@/shared/components/LoadError";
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

  const { data, error, isRetrying, onRetry } = useMonthSpending(month);

  return (
    <div data-wide className="contents">
      <title>{`${monthLabel(month)} · Finanzas`}</title>
      <PeriodHeader
        period={{
          today,
          month,
          // Reemplaza la entrada del historial: volver sale de Mes en vez de recorrer los meses vistos.
          onMonth: (mes) => setParams({ mes }, { replace: true }),
          isTitle: true,
        }}
      >
        {!error &&
          (data ? <MonthTotal month={month} today={today} data={data} /> : <TotalSkeleton />)}
      </PeriodHeader>
      {error ? (
        <div className="lg:max-w-sm">
          <LoadError error={error} isRetrying={isRetrying} onRetry={onRetry} />
        </div>
      ) : data ? (
        <MonthDetail month={month} today={today} data={data} />
      ) : (
        <DetailSkeleton />
      )}
    </div>
  );
}

type SummaryProps = {
  month: string;
  today: string;
  data: NonNullable<ReturnType<typeof useMonthSpending>["data"]>;
};

function MonthTotal({ month, today, data: { spentCents, average, isEmpty } }: SummaryProps) {
  if (isEmpty) {
    // En el teléfono basta con el aviso de abajo. En la computadora la cifra no desaparece de su lugar.
    return (
      <div className="px-2 max-lg:hidden">
        <BigTotal cents={0} />
      </div>
    );
  }
  const { phrase, detail } = compareMonth({ month, today, cents: spentCents, average });
  return (
    <div aria-live="polite" className="px-2 pt-5 lg:pt-0">
      <BigTotal cents={spentCents} />
      <p className="mt-1.5 text-lg leading-[1.35] text-foreground">{phrase}</p>
      <p className="mt-1 text-[15px] text-muted-foreground">{detail}</p>
    </div>
  );
}

function MonthDetail({ month, today, data }: SummaryProps) {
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
  const { spentCents, incomeCents, adjustments, categories } = data;
  return (
    <>
      {/* En la computadora son dos cards: en una sola, la cifra quedaría lejos de su nombre. */}
      <Card
        as="dl"
        className="mt-6 lg:grid lg:grid-cols-2 lg:gap-4 lg:divide-y-0 lg:rounded-none lg:bg-transparent lg:px-0"
      >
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
  <div className="flex min-h-14 items-center justify-between gap-4 lg:min-h-18 lg:flex-col lg:items-start lg:justify-center lg:gap-0 lg:rounded-card lg:bg-card lg:px-4 lg:py-3">
    <dt className="lg:text-sm lg:text-muted-foreground">{label}</dt>
    <dd className="font-medium whitespace-nowrap">{children}</dd>
  </div>
);

const TotalSkeleton = () => (
  <div aria-hidden className="px-2 pt-5 lg:pt-0">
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
);

const DetailSkeleton = () => (
  <Loading label="Cargando el mes">
    <SkeletonRows count={2} className="mt-6 lg:hidden" />
    <div className="mt-6 hidden grid-cols-2 gap-4 lg:grid">
      <SkeletonRows count={1} />
      <SkeletonRows count={1} />
    </div>
    <SkeletonRows count={6} detail className="mt-14" />
  </Loading>
);
