import { useQuery } from "@tanstack/react-query";
import { type Movement, addDays } from "contract";
import { Button } from "@/components/ui/button";
import { accountMovementsQuery } from "@/features/movements/api/movements.queries";
import { useNames } from "@/features/movements/api/useNames";
import { describeMovement } from "@/features/movements/utils/describe-movement";
import { RowText } from "@/shared/components/RowText";
import { fullDate } from "@/shared/utils/dates";
import { formatMoney } from "@/shared/utils/money";
import type { ClosingRow, ClosingView } from "../../api/useClosing.ts";
import { useCorrections } from "../../api/useCorrections.ts";

type Props = {
  view: ClosingView;
  row: ClosingRow;
  /** Los de la cuenta, si ya se tienen. */
  movements: Movement[] | undefined;
};

/** Lo que se apartó porque el banco todavía no lo muestra. A diferencia de las marcas, sí cambia la comparación. */
export function PendingMovements({ view, row, movements }: Props) {
  const { month, today, isConfirmed } = view;
  const { account, pendingIds } = row;
  const { names } = useNames();
  // El banco puede tardar en mostrar uno del mes anterior.
  const all = useQuery({
    ...accountMovementsQuery(account.id, addDays(`${month}-01`, -31)),
    enabled: pendingIds.length > 0 && !pendingIds.every((id) => hasMovement(movements, id)),
  });
  const { unmarkPending } = useCorrections({ month, accountId: account.id, today }, row);
  if (pendingIds.length === 0 || !names) return null;

  return (
    <section aria-label="Aún no aparecen en tu banco" className="mt-10 mb-10">
      <h3 className="font-semibold text-heading">Aún no aparecen en tu banco</h3>
      <p className="mt-1 text-sm text-secondary-foreground">No cuentan en la comparación.</p>
      <ul className="mt-2">
        {pendingIds.map((id) => {
          const movement = [...(movements ?? []), ...(all.data ?? [])].find((one) => one.id === id);
          const title = movement ? describeMovement(movement, names).title : "Un movimiento";
          const detail = movement
            ? `${fullDate(movement.date, today)} · ${formatMoney(movement.cents)}`
            : "De un mes anterior";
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

const hasMovement = (movements: Movement[] | undefined, id: string) =>
  movements?.some((one) => one.id === id) ?? false;
