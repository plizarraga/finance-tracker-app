import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { useNames } from "@/features/movements/api/useNames";
import { Amount } from "@/features/movements/components/Amount";
import { describeMovement } from "@/features/movements/utils/describe-movement";
import { Card } from "@/shared/components/Card";
import { RowText } from "@/shared/components/RowText";
import { Section } from "@/shared/components/Section";
import { combineQueries } from "@/shared/utils/combine-queries";
import { fullDate } from "@/shared/utils/dates";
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
      const detail = (
        <>
          {fullDate(movement.date, today)} · <Amount type={movement.type} cents={movement.cents} />
        </>
      );
      return { title: describeMovement(movement, names).title, detail };
    }
    const isKnown = names && movements.data && !movements.isPlaceholderData;
    const waiting = error ? "Sin sus datos" : "Cargando…";
    return { title: "Un movimiento", detail: isKnown ? "Ya no está en esta cuenta" : waiting };
  }

  return (
    <Section title="Aún no aparecen en tu banco">
      <p className="-mt-1 mb-3 px-2 text-[15px] text-secondary-foreground">
        No cuentan en la comparación.
      </p>
      {Boolean(error) && (
        <RetryLine className="mb-3" message="No se pudo cargar cuáles son." {...retry} />
      )}
      <Card as="ul">
        {pendingIds.map((id) => {
          const { title, detail } = describe(id);
          return (
            <li key={id} className="flex min-h-18 items-center gap-4">
              <RowText title={title} detail={detail} />
              <Button
                className="bg-icon"
                aria-label={`Ya aparece: ${title}`}
                disabled={!isConfirmed}
                onClick={() => unmarkPending(id, title)}
              >
                Ya aparece
              </Button>
            </li>
          );
        })}
      </Card>
    </Section>
  );
}
