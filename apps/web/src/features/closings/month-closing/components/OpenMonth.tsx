import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { errorMessage } from "@/core/http/client";
import { monthName } from "@/shared/utils/dates";
import { closeMonth } from "../../api/closing-writes.ts";
import type { ClosingView } from "../../api/useClosing.ts";
import { useRecordReconciled } from "../../api/useRecordReconciled.ts";
import { isReconciled, nextToReconcile } from "../../utils/progress.ts";
import { AccountCheck, type SheetProps } from "./AccountCheck.tsx";
import { AccountSteps } from "./AccountSteps.tsx";

type Props = SheetProps & {
  view: ClosingView;
  accountId: string | undefined;
  onSelect: (accountId: string) => void;
};

/** A la izquierda, las cuentas; a la derecha, una sola pregunta. En el teléfono las cuentas van en una hoja. */
export function OpenMonth(props: Props) {
  const { view, accountId, onSelect, sheet, onOpenSheet, onCloseSheet } = props;
  const { month, rows, today, isConfirmed } = view;
  const queryClient = useQueryClient();
  useRecordReconciled(view);
  const close = useMutation({ mutationFn: () => closeMonth(queryClient, month, today) });
  const row = rows.find((one) => one.accountId === accountId);
  const next = nextToReconcile(rows, accountId);
  const reconciled = rows.filter(isReconciled).length;
  const isFirst = useRef(true);
  const steps = <AccountSteps rows={rows} currentId={accountId} onSelect={onSelect} />;

  // El error de cerrar habla de las cuentas de ese momento.
  const { reset } = close;
  useEffect(() => {
    if (isFirst.current) isFirst.current = false;
    else reset();
  }, [accountId, reset]);

  const goOn = next ? (
    <Button
      variant="primary"
      disabled={!isConfirmed}
      onClick={() => onSelect(next.accountId)}
      className="sm:w-80"
    >
      <span className="truncate px-4">Seguir con {next.account.name}</span>
    </Button>
  ) : (
    <Button
      variant="primary"
      disabled={!isConfirmed || close.isPending}
      onClick={() => close.mutate()}
      className="sm:w-80"
    >
      {close.isPending ? "Cerrando…" : `Cerrar ${monthName(month).toLowerCase()}`}
    </Button>
  );

  function content() {
    if (row) {
      return (
        <AccountCheck
          // Otra cuenta es otra pregunta: nada de lo tecleado pasa de una a otra.
          key={row.accountId}
          view={view}
          row={row}
          goOn={goOn}
          sheet={sheet}
          onOpenSheet={onOpenSheet}
          onCloseSheet={onCloseSheet}
        />
      );
    }
    return (
      <>
        <h2 className="text-[28px] leading-tight font-semibold tracking-[-0.5px] text-heading">
          {accountId ? "Esta cuenta ya no entra en el cierre" : "Todas las cuentas cuadran"}
        </h2>
        <p className="mt-1.5 mb-8 text-secondary-foreground">
          {accountId
            ? "Se archivó. Restáurala en Preferencias si quieres cuadrarla."
            : "Ya puedes cerrar el mes."}
        </p>
        {goOn}
      </>
    );
  }

  return (
    <div className="flex w-full max-w-[1040px] flex-1 flex-col px-6 pt-3 min-[1101px]:mx-auto min-[1101px]:grid min-[1101px]:grid-cols-[240px_minmax(0,720px)] min-[1101px]:items-start min-[1101px]:gap-20 min-[1101px]:px-0 min-[1101px]:pt-10">
      <nav aria-label="Cuentas del cierre" className="hidden min-[1101px]:block">
        {steps}
      </nav>
      <Button
        variant="text"
        aria-haspopup="dialog"
        onClick={() => onOpenSheet("accounts")}
        className="-ml-4 self-start min-[1101px]:hidden"
      >
        {reconciled} de {rows.length} cuentas cuadran
        <ChevronDown aria-hidden className="size-[18px]" strokeWidth={1.8} />
      </Button>
      <section className="flex w-full max-w-[720px] flex-1 flex-col pt-2 min-[1101px]:pt-0">
        {close.error && (
          <p role="alert" className="mb-6 text-destructive">
            {errorMessage(close.error)}
          </p>
        )}
        {content()}
      </section>
      {sheet === "accounts" && (
        <Sheet title="Cuentas" onClose={onCloseSheet}>
          {steps}
        </Sheet>
      )}
    </div>
  );
}
