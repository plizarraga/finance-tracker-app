import { isReconciled } from "contract";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { errorMessage } from "@/core/http/client";
import { UnsentNote } from "@/features/templates/outbox/components/UnsentNote";
import { Card } from "@/shared/components/Card";
import { monthName } from "@/shared/utils/dates";
import { closeMonth } from "../../api/closing-writes.ts";
import type { ClosingView } from "../../api/useClosing.ts";
import { useRecordReconciled } from "../../api/useRecordReconciled.ts";
import { nextToReconcile } from "../../utils/progress.ts";
import type { Sheets } from "@/shared/hooks/useSheet";
import { AccountCheck } from "./AccountCheck.tsx";
import { AccountSteps } from "./AccountSteps.tsx";
import { StepHeading } from "./StepHeading.tsx";

type Props = {
  view: ClosingView;
  accountId: string | undefined;
  onSelect: (accountId: string) => void;
  sheets: Sheets;
};

/** A la izquierda, las cuentas; a la derecha, una sola pregunta. En el teléfono las cuentas van en una hoja. */
export function OpenMonth(props: Props) {
  const { view, accountId, onSelect, sheets } = props;
  const { month, rows, today, isConfirmed } = view;
  const queryClient = useQueryClient();
  useRecordReconciled(view);
  const close = useMutation({ mutationFn: () => closeMonth(queryClient, month, today) });
  const row = rows.find((one) => one.accountId === accountId);
  const next = nextToReconcile(rows, today, accountId);
  const reconciled = rows.filter((one) => isReconciled(one, today)).length;
  const isFirst = useRef(true);
  const steps = (
    <AccountSteps rows={rows} today={today} currentId={accountId} onSelect={onSelect} />
  );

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
      <span className="truncate px-4">Seguir con «{next.account.name}»</span>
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
          sheets={sheets}
        />
      );
    }
    return (
      <>
        <StepHeading>
          {accountId ? "Esta cuenta ya no entra en el cierre" : "Todas las cuentas cuadran"}
        </StepHeading>
        <p className="mt-1.5 mb-8 px-2 text-secondary-foreground">
          {accountId
            ? "Se archivó. Restáurala en Tú → Cuentas y categorías si quieres cuadrarla."
            : "Ya puedes cerrar el mes."}
        </p>
        {goOn}
      </>
    );
  }

  return (
    <div className="flex w-full max-w-[1040px] flex-1 flex-col px-4 pt-1 min-[1101px]:mx-auto min-[1101px]:grid min-[1101px]:grid-cols-[280px_minmax(0,1fr)] min-[1101px]:items-start min-[1101px]:gap-12 min-[1101px]:pt-6">
      <nav aria-label="Cuentas del cierre" className="hidden min-[1101px]:block">
        <Card>{steps}</Card>
      </nav>
      <Button
        aria-haspopup="dialog"
        onClick={() => sheets.open("accounts")}
        className="self-start min-[1101px]:hidden"
      >
        {reconciled} de {rows.length} cuentas cuadran
        <ChevronDown aria-hidden className="size-[18px]" strokeWidth={1.8} />
      </Button>
      <section className="flex w-full max-w-[720px] flex-1 flex-col pt-5 min-[1101px]:pt-0">
        <UnsentNote className="mb-3" />
        {close.error && (
          <p role="alert" className="mb-6 px-2 text-destructive">
            {errorMessage(close.error)}
          </p>
        )}
        {content()}
      </section>
      {sheets.sheet === "accounts" && (
        <Sheet title="Cuentas" onClose={sheets.close}>
          {steps}
        </Sheet>
      )}
    </div>
  );
}
