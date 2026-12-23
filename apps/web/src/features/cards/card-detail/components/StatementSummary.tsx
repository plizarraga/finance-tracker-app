import type { CardStatement } from "contract";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { type OtherState, OTHER_PATH } from "@/features/templates/template-paths";
import { fullDate } from "@/shared/utils/dates";
import { formatMoney } from "@/shared/utils/money";
import type { CardView } from "../../api/useCard.ts";
import {
  cardPath,
  cardPaymentPath,
  cardPurchasesPath,
  cardStatementPath,
} from "../../card-paths.ts";
import { payableCents, statementStatus } from "../../statement-status.ts";
import { CardAmount } from "./CardAmount.tsx";

type Props = { view: CardView; statement: CardStatement };

/** Cuánto es el corte y lo único que toca hacer con él. */
export function StatementSummary({ view, statement }: Props) {
  const { account, isClosed, today } = view;
  const status = statementStatus(statement);
  const payCents = payableCents(statement);
  const cut = `el corte del ${fullDate(statement.date, today)}`;
  const due = dueText(statement, today);
  const pay = (variant: "primary" | "text") =>
    payCents > 0 && (
      <Button asChild variant={variant} className="w-full text-[17px]">
        <Link to={cardPaymentPath(account.id)}>Ya la pagué</Link>
      </Button>
    );

  switch (status.kind) {
    case "uncompared":
      return (
        <CardAmount cents={statement.askedCents} text={`Es lo que registraste hasta ${cut}`}>
          {isClosed ? (
            pay("primary")
          ) : (
            <Button asChild variant="primary">
              <Link to={cardStatementPath(account.id)}>
                <span className="truncate">Comparar con {account.name}</span>
              </Link>
            </Button>
          )}
        </CardAmount>
      );

    case "asksLess": {
      const hasCandidates = (statement.captured?.candidates.length ?? 0) > 0;
      return (
        <CardAmount
          cents={payCents}
          text={payCents > 0 ? due : `Ya pagaste ${cut}`}
          notice={
            <>
              <p>{`Pide ${formatMoney(status.cents)} menos de lo que registraste hasta ${cut}`}</p>
              {!hasCandidates && !isClosed && (
                <p className="mt-1 text-secondary-foreground">
                  No hay compras cerca del corte que pudieran seguir en proceso. Revisa los montos
                  en Movimientos.
                </p>
              )}
            </>
          }
        >
          {hasCandidates && !isClosed ? (
            <>
              <Button asChild variant="primary">
                <Link to={cardPurchasesPath(account.id)}>Buscar la compra en proceso</Link>
              </Button>
              {pay("text")}
            </>
          ) : (
            pay("primary")
          )}
        </CardAmount>
      );
    }

    case "asksMore": {
      const start: OtherState["start"] = {
        type: "expense",
        cents: status.cents,
        accountId: account.id,
        returnTo: cardPath(account.id),
        cutoff: {
          date: statement.date,
          note: `El corte fue el ${fullDate(statement.date, today)}: con esta fecha entra en el siguiente.`,
        },
      };
      return (
        <CardAmount
          cents={payCents}
          text={payCents > 0 ? due : `Ya pagaste ${cut}`}
          notice={
            <p>{`Pide ${formatMoney(status.cents)} más de lo que registraste hasta ${cut}`}</p>
          }
        >
          {isClosed ? (
            pay("primary")
          ) : (
            <>
              <Button asChild variant="primary">
                <Link to={OTHER_PATH} state={{ start } satisfies OtherState}>
                  Agregar la que falta
                </Link>
              </Button>
              {pay("text")}
            </>
          )}
        </CardAmount>
      );
    }

    case "toPay":
      return (
        <CardAmount cents={payCents} text={due}>
          {pay("primary")}
        </CardAmount>
      );
    case "overpaid":
      return (
        <CardAmount
          cents={0}
          text={`Pagaste ${formatMoney(status.cents)} de más. Cuentan para el siguiente corte.`}
        />
      );
    case "paid":
      return <CardAmount cents={0} text={`Ya pagaste ${cut}`} />;
    case "nothingDue":
      return <CardAmount cents={0} text={`No hay nada que pagar ${cut.replace(/^el /, "del ")}`} />;
  }
}

function dueText({ captured, suggestedDueDate }: CardStatement, today: string): string {
  const dueDate = captured?.dueDate ?? suggestedDueDate;
  if (dueDate === today) return "Hoy es el último día para pagar sin generar intereses";
  const day = fullDate(dueDate, today);
  return dueDate < today
    ? `La fecha para pagar era el ${day}`
    : `Paga antes del ${day} para no generar intereses`;
}
