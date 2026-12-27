import { availableCredit, type ListedAccount } from "contract";
import { Link } from "react-router";
import { cardPath } from "@/features/cards/card-paths";
import { dueStatus } from "@/features/cards/payment-status";
import { Card } from "@/shared/components/Card";
import { IconCircle } from "@/shared/components/IconCircle";
import { RowText } from "@/shared/components/RowText";
import { ShareBar } from "@/shared/components/ShareBar";
import { useToday } from "@/shared/hooks/useToday";
import { cn } from "@/shared/utils/cn";
import { shortDate } from "@/shared/utils/dates";
import { formatMoney } from "@/shared/utils/money";
import { accountLook } from "../../account-look.ts";

/** Una tarjeta de crédito: lo que toca pagar y, debajo, qué tanto de su límite se debe. Se abre para pagarla. */
export function CreditCardRow({ account }: { account: ListedAccount }) {
  const today = useToday();
  const { icon, detail: kind } = accountLook(account);
  const { limitCents = null, statement = null, nextStatementDate = null } = account.card ?? {};
  const owedCents = 0 - account.balanceCents;
  const availableCents = availableCredit(limitCents, owedCents);
  const owed = { label: owedCents < 0 ? "A tu favor" : "Debes", cents: Math.abs(owedCents) };
  // Sin un corte no se sabe cuánto toca pagar: lo principal es la deuda, y ya no se repite abajo.
  const main = statement ? { label: "Por pagar", cents: statement.remainingCents } : owed;

  function detail() {
    if (statement && statement.remainingCents > 0) {
      return `${dueStatus(statement.dueDate, today).text} · ${shortDate(statement.dueDate)}`;
    }
    return nextStatementDate ? `Siguiente corte: ${shortDate(nextStatementDate)}` : kind;
  }

  return (
    <Card as="li">
      <Link
        to={cardPath(account.id)}
        className="-mx-4 block rounded-card px-4 transition-opacity active:opacity-55"
      >
        <span className="-mx-0.5 flex min-h-18 items-center gap-3">
          <IconCircle icon={icon} />
          <RowText title={account.name} detail={detail()} />{" "}
          <span className="shrink-0 text-right">
            <span className="block font-medium">{formatMoney(main.cents)}</span>{" "}
            <span className="block text-sm text-muted-foreground">{main.label}</span>
          </span>
        </span>
        {limitCents !== null && (
          <ShareBar share={Math.min(1, Math.max(0, owedCents) / limitCents)} />
        )}
        {(statement || limitCents !== null) && (
          <span
            className={cn(
              "flex flex-wrap justify-between gap-x-3 pb-4 text-sm text-muted-foreground",
              limitCents !== null && "pt-2",
            )}
          >
            {statement && <Figure {...owed} />}
            {availableCents !== null && <Figure label="Disponible" cents={availableCents} />}
          </span>
        )}
      </Link>
    </Card>
  );
}

function Figure({ label, cents }: { label: string; cents: number }) {
  return (
    <>
      {" "}
      <span>
        {label} <span className="font-medium text-secondary-foreground">{formatMoney(cents)}</span>
      </span>
    </>
  );
}
