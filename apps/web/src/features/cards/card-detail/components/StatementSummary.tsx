import { type CardStatement, statementDueDate } from "contract";
import { Link, type LinkProps } from "react-router";
import { Button } from "@/components/ui/button";
import { type BlankCaptureState, BLANK_CAPTURE_PATH } from "@/features/templates/template-paths";
import { cn } from "@/shared/utils/cn";
import { fullDate } from "@/shared/utils/dates";
import { formatMoney } from "@/shared/utils/money";
import type { CardView } from "../../api/useCard.ts";
import {
  cardPath,
  cardPaymentPath,
  cardPurchasesPath,
  cardStatementPath,
} from "../../card-paths.ts";
import { paymentStatus } from "../../payment-status.ts";
import { statementStatus } from "../../statement-status.ts";
import { CardAmount } from "./CardAmount.tsx";

type Props = { view: CardView; statement: CardStatement };

/** Cuánto es el corte y lo único que toca hacer con él. */
export function StatementSummary({ view, statement }: Props) {
  const { account, isConfirmed, today } = view;
  const status = statementStatus(statement);
  const payment = paymentStatus(statement, today);
  const { captured, remainingCents } = statement;
  const date = fullDate(statement.date, today);
  const nothingToPay = `No hay nada que pagar del corte del ${date}`;
  const paid = `Ya pagaste el corte del ${date}`;

  /** Lo que se paga, o por qué no hay qué pagar, mientras el corte no cuadra. */
  const unbalancedText = () => {
    if (remainingCents > 0) return dueText(statement, today);
    return captured && captured.bankCents > 0 ? paid : nothingToPay;
  };
  const pay = (variant: "primary" | "text") =>
    remainingCents > 0 && (
      <ConfirmedLink
        isConfirmed={isConfirmed}
        variant={variant}
        // El botón de solo texto ya trae aire: lo que sigue se le acerca.
        className={cn("w-full text-base", variant === "text" && "-mb-4")}
        to={cardPaymentPath(account.id)}
      >
        Ya la pagué
      </ConfirmedLink>
    );

  switch (status.kind) {
    case "uncompared":
      return (
        <CardAmount
          status={payment}
          cents={remainingCents}
          text={`${uncomparedText(statement)} hasta el corte del ${date}`}
        >
          <Button asChild variant="primary">
            <Link to={cardStatementPath(account.id)}>
              <span className="truncate">Comparar con «{account.name}»</span>
            </Link>
          </Button>
        </CardAmount>
      );

    case "asksLess": {
      const hasCandidates = (captured?.candidates.length ?? 0) > 0;
      return (
        <CardAmount
          status={payment}
          cents={remainingCents}
          text={unbalancedText()}
          notice={
            <>
              <p>{`Pide ${formatMoney(status.cents)} menos de lo que registraste hasta el corte del ${date}`}</p>
              {!hasCandidates && (
                <p className="mt-1 text-secondary-foreground">
                  No hay compras cerca del corte que pudieran seguir en proceso. Revisa los montos
                  en Movimientos.
                </p>
              )}
            </>
          }
        >
          {hasCandidates ? (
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
      const start: BlankCaptureState["start"] = {
        type: "expense",
        cents: status.cents,
        accountId: account.id,
        returnTo: cardPath(account.id),
        cutoff: {
          date: statement.date,
          note: `El corte fue el ${date}: con esta fecha entra en el siguiente.`,
        },
      };
      return (
        <CardAmount
          status={payment}
          cents={remainingCents}
          text={unbalancedText()}
          notice={
            <p>{`Pide ${formatMoney(status.cents)} más de lo que registraste hasta el corte del ${date}`}</p>
          }
        >
          <ConfirmedLink
            isConfirmed={isConfirmed}
            variant="primary"
            to={BLANK_CAPTURE_PATH}
            state={{ start } satisfies BlankCaptureState}
          >
            Registrar la que falta
          </ConfirmedLink>
          {pay("text")}
        </CardAmount>
      );
    }

    case "toPay":
      return (
        <CardAmount status={payment} cents={remainingCents} text={dueText(statement, today)}>
          {pay("primary")}
        </CardAmount>
      );
    case "overpaid":
      return (
        <CardAmount
          status={payment}
          cents={0}
          text={`Pagaste ${formatMoney(status.cents)} de más. Cuentan para el siguiente corte.`}
        />
      );
    case "paid":
      return <CardAmount status={payment} cents={0} text={paid} />;
    case "nothingDue":
      return <CardAmount status={payment} cents={0} text={nothingToPay} />;
  }
}

type ConfirmedLinkProps = Pick<LinkProps, "to" | "state"> & {
  isConfirmed: boolean;
  variant: "primary" | "text";
  className?: string;
  children: string;
};

/** Lleva a registrar un monto que se propone: espera a que ya cuente lo último que se registró. */
function ConfirmedLink(props: ConfirmedLinkProps) {
  const { isConfirmed, variant, className, children, ...link } = props;
  return isConfirmed ? (
    <Button asChild variant={variant} className={className}>
      <Link {...link}>{children}</Link>
    </Button>
  ) : (
    <Button disabled variant={variant} className={className}>
      {children}
    </Button>
  );
}

/** Sin saber lo que pide el banco, solo se habla de lo registrado en la app. */
function uncomparedText({ askedCents, paidCents, remainingCents }: CardStatement): string {
  if (askedCents <= 0) return "No registraste nada que pagar";
  if (remainingCents === 0) return "Ya pagaste lo que registraste";
  return paidCents > 0 ? "Es lo que falta de lo que registraste" : "Es lo que registraste";
}

function dueText(statement: CardStatement, today: string): string {
  const dueDate = statementDueDate(statement);
  if (dueDate === today) return "Hoy es el último día para pagar sin generar intereses";
  const day = fullDate(dueDate, today);
  return dueDate < today
    ? `La fecha límite era el ${day}`
    : `Paga a más tardar el ${day} para no generar intereses`;
}
