import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { useNames } from "@/features/movements/api/useNames";
import { describeMovement } from "@/features/movements/utils/describe-movement";
import { RowText } from "@/shared/components/RowText";
import { combineQueries } from "@/shared/utils/combine-queries";
import { fullDate } from "@/shared/utils/dates";
import { formatMoney } from "@/shared/utils/money";
import { pendingMovementsQuery } from "../../api/pending-movements.ts";
import { type ClosingRow, type ClosingView, checkKey } from "../../api/useClosing.ts";
import { useCorrections } from "../../api/useCorrections.ts";
import { RetryLine } from "./RetryLine.tsx";

type Props = { view: ClosingView; row: ClosingRow };

/** Lo que se apartó porque el banco todavía no lo muestra. A diferencia de las marcas, sí cambia la comparación. */
export function PendingMovements({ view, row }: Props) {
  const { today, isConfirmed } = view;
  const { pendingIds } = row;
  const key = checkKey(view, row);
  const { names, queries } = useNames();
  const movements = useQuery({
    ...pendingMovementsQuery(key, pendingIds),
    enabled: pendingIds.length > 0,
    placeholderData: keepPreviousData,
  });
  const { error, ...retry } = combineQueries([movements, ...queries]);
  const { unmarkPending } = useCorrections(key, row);
  if (pendingIds.length === 0) return null;

  function describe(id: string) {
    const movement = names && movements.data?.find((one) => one.id === id);
    if (movement) {
      const detail = `${fullDate(movement.date, today)} · ${formatMoney(movement.cents)}`;
      return { title: describeMovement(movement, names).title, detail };
    }
    const isKnown = names && movements.data && !movements.isPlaceholderData;
    const waiting = error ? "Sin sus datos" : "Cargando…";
    return { title: "Un movimiento", detail: isKnown ? "Ya no está en esta cuenta" : waiting };
  }

  return (
    <section aria-label="Aún no aparecen en tu banco" className="mt-10 mb-10">
      <h3 className="font-semibold text-heading">Aún no aparecen en tu banco</h3>
      <p className="mt-1 text-sm text-secondary-foreground">No cuentan en la comparación.</p>
      {Boolean(error) && (
        <RetryLine className="mt-3" message="No se pudo cargar cuáles son." {...retry} />
      )}
      <ul className="mt-2">
        {pendingIds.map((id) => {
          const { title, detail } = describe(id);
          return (
            <li key={id} className="flex min-h-16 items-center justify-between gap-4 border-b">
              <RowText title={title} detail={detail} />
              <Button
                aria-label={`Ya aparece: ${title}`}
                disabled={!isConfirmed}
                onClick={() => unmarkPending(id, title)}
              >
                Ya aparece
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
