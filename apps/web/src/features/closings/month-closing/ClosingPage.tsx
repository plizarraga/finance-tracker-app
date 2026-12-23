import { useQueryClient, useQuery } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { Navigate, useParams, useSearchParams } from "react-router";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ACCOUNTS_PATH } from "@/features/accounts/account-paths";
import { EmptyState } from "@/shared/components/EmptyState";
import { LoadError } from "@/shared/components/LoadError";
import { Loading } from "@/shared/components/Loading";
import { useGoBack } from "@/shared/hooks/useGoBack";
import { useSheet } from "@/shared/hooks/useSheet";
import { useToday } from "@/shared/hooks/useToday";
import { monthName } from "@/shared/utils/dates";
import { closingListQuery } from "../api/closings.queries.ts";
import { reopenMonth } from "../api/closing-writes.ts";
import { type ClosingView, useClosing } from "../api/useClosing.ts";
import { ACCOUNT_PARAM, closingPath } from "../closing-paths.ts";
import { nextToReconcile } from "../utils/progress.ts";
import { isClosable, lastClosedMonth } from "../utils/closing-month.ts";
import { ClosedMonth } from "./components/ClosedMonth.tsx";
import { OpenMonth } from "./components/OpenMonth.tsx";
import { ReopenSheet } from "./components/ReopenSheet.tsx";

/** Cuadrar cada cuenta con el banco y el efectivo, y cerrar el mes. */
export function ClosingPage() {
  const { month = "" } = useParams();
  return isClosable(month, useToday()) ? (
    <MonthClosing key={month} month={month} />
  ) : (
    <Navigate to={ACCOUNTS_PATH} replace />
  );
}

function MonthClosing({ month }: { month: string }) {
  const { view, error, retry } = useClosing(month);
  const goBack = useGoBack(ACCOUNTS_PATH);
  const isClosed = view !== undefined && view.closing.closedAt !== null;
  const title = `Cierre de ${monthName(month).toLowerCase()}`;

  return (
    <main className="mx-auto flex min-h-dvh flex-col pt-[env(safe-area-inset-top)] pb-[calc(var(--bottom-bar)+max(24px,env(safe-area-inset-bottom)))]">
      <title>{`${title} · Finanzas`}</title>
      <header className="flex min-h-16 items-center justify-between gap-4 border-b px-6 sm:min-h-20 min-[1101px]:px-10">
        <h1 className="min-w-0 font-semibold text-heading">{title}</h1>
        {!isClosed && (
          <Button variant="text" className="-mr-4" onClick={goBack}>
            Seguir después
          </Button>
        )}
      </header>
      {view ? (
        <MonthContent view={view} onDone={goBack} />
      ) : (
        <div className="w-full max-w-[1040px] px-6 min-[1101px]:mx-auto min-[1101px]:px-10">
          {error ? <LoadError error={error} {...retry} /> : <ClosingSkeleton />}
        </div>
      )}
    </main>
  );
}

function MonthContent({ view, onDone }: { view: ClosingView; onDone: () => void }) {
  const { month, closing, rows } = view;
  const queryClient = useQueryClient();
  const closings = useQuery(closingListQuery);
  const { sheet, open, close } = useSheet();
  const isClosed = closing.closedAt !== null;

  if (isClosed) {
    return (
      <>
        <ClosedMonth
          view={view}
          onDone={onDone}
          failedList={closings.data || !closings.error ? undefined : closings}
          onReopen={
            lastClosedMonth(closings.data ?? []) === month ? () => open("reopen") : undefined
          }
        />
        {sheet === "reopen" && (
          <ReopenSheet
            month={month}
            onReopen={() => reopenMonth(queryClient, month)}
            onClose={close}
          />
        )}
      </>
    );
  }
  if (rows.length === 0) {
    return (
      <div className="px-6">
        <EmptyState title="No hay cuentas que cuadrar">
          Agrega o restaura una en Preferencias.
        </EmptyState>
      </div>
    );
  }
  return <SelectedAccount view={view} />;
}

/** Qué cuenta se está cuadrando. Se fija en la dirección: al cuadrar no salta sola a la siguiente. */
function SelectedAccount({ view }: { view: ClosingView }) {
  const [params, setParams] = useSearchParams();
  const { sheet, open, close } = useSheet();
  const picked = useRef<string>(undefined);
  const accountId = params.get(ACCOUNT_PARAM) ?? undefined;
  const missing = nextToReconcile(view.rows);

  function select(id: string) {
    // Con la hoja abierta primero se cierra: la dirección se cambia en la entrada de esta pantalla.
    if (sheet) {
      picked.current = id;
      close();
    } else setParams({ [ACCOUNT_PARAM]: id }, { replace: true });
  }
  useEffect(() => {
    const id = picked.current;
    if (!id || sheet) return;
    picked.current = undefined;
    setParams({ [ACCOUNT_PARAM]: id }, { replace: true });
  }, [sheet, setParams]);

  if (!accountId && missing) {
    return <Navigate to={closingPath(view.month, missing.accountId)} replace />;
  }
  return (
    <OpenMonth
      view={view}
      accountId={accountId}
      onSelect={select}
      sheet={sheet}
      onOpenSheet={open}
      onCloseSheet={close}
    />
  );
}

function ClosingSkeleton() {
  return (
    <Loading label="Cargando el cierre">
      <div className="pt-10">
        <Skeleton className="h-8 w-80 max-w-full" />
        <Skeleton className="mt-5 h-20 w-full max-w-[720px] rounded-2xl" />
      </div>
    </Loading>
  );
}
