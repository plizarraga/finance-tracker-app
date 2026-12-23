import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { errorMessage } from "@/core/http/client";
import { ACCOUNTS_PATH, accountPath } from "@/features/accounts/account-paths";
import { UnsentNote } from "@/features/templates/outbox/components/UnsentNote";
import { BackButton } from "@/shared/components/BackButton";
import { Card } from "@/shared/components/Card";
import { EmptyState } from "@/shared/components/EmptyState";
import { LoadError } from "@/shared/components/LoadError";
import { Loading } from "@/shared/components/Loading";
import { Screen } from "@/shared/components/Screen";
import { SkeletonRows } from "@/shared/components/SkeletonRows";
import { fullDate } from "@/shared/utils/dates";
import { formatMoney, shortMoney } from "@/shared/utils/money";
import { type CardView, useCard } from "../api/useCard.ts";
import { cardLimitPath, cardStatementPath } from "../card-paths.ts";
import { CardAmount } from "./components/CardAmount.tsx";
import { CardFact } from "./components/CardFact.tsx";
import { MovedPurchases } from "./components/MovedPurchases.tsx";
import { StatementSummary } from "./components/StatementSummary.tsx";

/** La tarjeta de crédito: cuánto se paga del último corte, hasta cuándo y qué falta para que cuadre. */
export function CardPage() {
  const { account, view, isMissing, error, retry } = useCard();

  function content() {
    if (view) return <CardDetail view={view} />;
    if (isMissing) {
      return (
        <EmptyState title="Esta tarjeta no existe">Vuelve a Cuentas para elegir otra.</EmptyState>
      );
    }
    if (error) return <LoadError error={error} {...retry} />;
    return (
      <Loading label="Cargando la tarjeta">
        <Skeleton className="mx-2 mt-8 mb-8 h-9 w-52 max-w-full" />
        <SkeletonRows count={4} />
      </Loading>
    );
  }

  return (
    <Screen title={account?.name ?? "Tarjeta"} back={<BackButton fallback={ACCOUNTS_PATH} />}>
      <UnsentNote />
      {content()}
    </Screen>
  );
}

function CardDetail({ view }: { view: CardView }) {
  const { account, card, statement, refresh } = view;
  const { owedCents, limitCents, availableCents } = card;
  const captured = statement?.captured;
  const debt =
    owedCents < 0
      ? { label: "Saldo a tu favor", value: formatMoney(-owedCents) }
      : { label: "Debes en total", value: formatMoney(owedCents) };

  return (
    <>
      {refresh.error ? <RefreshError {...refresh} /> : null}
      {statement ? (
        <StatementSummary view={view} statement={statement} />
      ) : (
        <NoStatement view={view} />
      )}
      <Card as="ul" className="mt-6">
        {captured && (
          <CardFact
            label="Lo que pide el banco"
            value={formatMoney(captured.bankCents)}
            to={cardStatementPath(account.id)}
          />
        )}
        {statement && statement.paidCents > 0 && (
          <CardFact label="Ya pagaste" value={formatMoney(statement.paidCents)} />
        )}
        {statement && (
          <CardFact label="Compras después del corte" value={formatMoney(statement.afterCents)} />
        )}
        <CardFact {...debt} />
        <CardFact
          label={limitCents === null ? "Disponible" : `Disponible de ${shortMoney(limitCents)}`}
          value={availableCents === null ? "Captura tu límite" : formatMoney(availableCents)}
          to={cardLimitPath(account.id)}
        />
      </Card>
      {statement && <MovedPurchases view={view} statement={statement} />}
    </>
  );
}

/** Se queda lo que ya se veía, pero puede que no cuente lo último que se registró. */
function RefreshError({ error, isRetrying, onRetry }: CardView["refresh"]) {
  return (
    <div className="mt-6">
      <p role="alert" className="mb-3 px-2 text-pretty text-secondary-foreground">
        No se pudo actualizar, y lo que ves puede haber cambiado. {errorMessage(error)}
      </p>
      <Button disabled={isRetrying} onClick={onRetry}>
        Reintentar
      </Button>
    </div>
  );
}

/** Sin día de corte no hay qué comparar; con él, puede que el primero todavía no llegue. */
function NoStatement({ view: { account, card, today } }: { view: CardView }) {
  const cents = Math.abs(card.owedCents);
  const text = card.owedCents < 0 ? "Saldo a tu favor" : "Es lo que debes hoy";
  if (card.nextStatement) {
    return (
      <CardAmount
        cents={cents}
        text={`${text}. El primer corte es el ${fullDate(card.nextStatement.date, today)}.`}
      />
    );
  }
  return (
    <CardAmount
      cents={cents}
      text={text}
      notice={<p>Falta el día de corte para saber cuánto pagar y hasta cuándo.</p>}
    >
      <Button asChild variant="primary">
        <Link to={accountPath(account.id)}>Capturar el día de corte</Link>
      </Button>
    </CardAmount>
  );
}
