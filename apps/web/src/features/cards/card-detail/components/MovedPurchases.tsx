import type { CardStatement } from "contract";
import { Button } from "@/components/ui/button";
import { Card } from "@/shared/components/Card";
import { RowText } from "@/shared/components/RowText";
import { Section } from "@/shared/components/Section";
import { fullDate } from "@/shared/utils/dates";
import { signedMoney } from "@/features/movements/utils/signed-money";
import type { CardView } from "../../api/useCard.ts";
import { useReturnPurchase } from "../../api/useReturnPurchase.ts";

type Props = { view: CardView; statement: CardStatement };

/** Las que se pasaron al siguiente corte, con cómo regresar cada una. */
export function MovedPurchases({ view, statement }: Props) {
  const { account, today } = view;
  const returnPurchase = useReturnPurchase({ id: account.id, today }, statement.date);
  if (statement.movedPurchases.length === 0) return null;
  return (
    <Section title="Pasaste al siguiente corte">
      <Card as="ul">
        {statement.movedPurchases.map((purchase) => (
          <li key={purchase.id} className="flex min-h-18 items-center justify-between gap-3">
            <RowText
              title={purchase.name}
              detail={`${signedMoney({ type: "expense", cents: purchase.cents })} · ${fullDate(purchase.date, today)}`}
            />
            <Button
              className="bg-icon"
              aria-label={`Regresar ${purchase.name} a este corte`}
              onClick={() => returnPurchase(purchase)}
            >
              Regresar
            </Button>
          </li>
        ))}
      </Card>
    </Section>
  );
}
