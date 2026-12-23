import type { CardStatement } from "contract";
import { Button } from "@/components/ui/button";
import { RowText } from "@/shared/components/RowText";
import { fullDate } from "@/shared/utils/dates";
import { formatMoney } from "@/shared/utils/money";
import type { CardView } from "../../api/useCard.ts";
import { useReturnPurchase } from "../../api/useReturnPurchase.ts";

type Props = { view: CardView; statement: CardStatement };

/** Las que se pasaron al siguiente corte, con cómo regresar cada una. */
export function MovedPurchases({ view, statement }: Props) {
  const { account, isClosed, today } = view;
  const returnPurchase = useReturnPurchase({ id: account.id, today }, statement.date);
  if (statement.movedPurchases.length === 0) return null;
  return (
    <section className="mt-10">
      <h2 className="text-sm text-muted-foreground">Pasaste al siguiente corte</h2>
      <ul>
        {statement.movedPurchases.map((purchase) => (
          <li
            key={purchase.id}
            className="flex min-h-18 items-center justify-between gap-3 border-b"
          >
            <RowText
              title={purchase.name}
              detail={`${formatMoney(purchase.cents)} · ${fullDate(purchase.date, today)}`}
            />
            {!isClosed && (
              <Button
                aria-label={`Regresar ${purchase.name} a este corte`}
                onClick={() => returnPurchase(purchase)}
              >
                Regresar
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
