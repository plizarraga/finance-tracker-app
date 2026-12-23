import { useQuery } from "@tanstack/react-query";
import type { Account } from "contract";
import { ChevronRight, Settings } from "lucide-react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cardPath } from "@/features/cards/card-paths";
import { ClosedMonthLink, ClosingNotice } from "@/features/closings/components/ClosingNotice";
import { SETTINGS_PATH } from "@/features/settings/settings-path";
import { BigTotal } from "@/shared/components/BigTotal";
import { EmptyState } from "@/shared/components/EmptyState";
import { Loading } from "@/shared/components/Loading";
import { LoadError } from "@/shared/components/LoadError";
import { RowText } from "@/shared/components/RowText";
import { Screen } from "@/shared/components/Screen";
import { SkeletonRows } from "@/shared/components/SkeletonRows";
import { useToday } from "@/shared/hooks/useToday";
import { combineQueries } from "@/shared/utils/combine-queries";
import { shortDate } from "@/shared/utils/dates";
import { formatMoney } from "@/shared/utils/money";
import { accountsQuery } from "../api/accounts.queries.ts";
import { visibleAccounts } from "../visible-accounts.ts";

export function AccountListPage() {
  const settings = (
    <Button asChild variant="icon">
      <Link to={SETTINGS_PATH} aria-label="Preferencias">
        <Settings aria-hidden strokeWidth={1.8} />
      </Link>
    </Button>
  );
  return (
    <Screen title="Cuentas" action={settings}>
      <Balances />
    </Screen>
  );
}

function Balances() {
  const query = useQuery(accountsQuery);
  const { error, ...retry } = combineQueries([query]);

  if (error) return <LoadError error={error} {...retry} />;
  if (!query.data) return <BalancesSkeleton />;
  const { accounts, totalCents } = visibleAccounts(query.data);
  if (accounts.length === 0) {
    return <EmptyState title="Aún no hay cuentas">Aquí vas a ver el saldo de cada una.</EmptyState>;
  }
  return (
    <>
      <div className="pt-9 pb-7">
        <BigTotal cents={totalCents} />
        <p className="mt-1.5 leading-[1.35] text-secondary-foreground">
          Lo que tienes, ya sin lo que debes
        </p>
      </div>
      <ClosingNotice accounts={query.data} />
      <ul>
        {accounts.map((account) =>
          account.kind === "credit" ? (
            <CreditCardRow key={account.id} account={account} />
          ) : (
            <li
              key={account.id}
              className="flex min-h-15 items-center justify-between gap-4 border-b last:border-0"
            >
              <RowText title={account.name} />
              <span className="shrink-0 font-medium">{formatMoney(account.balanceCents)}</span>
            </li>
          ),
        )}
      </ul>
      <ClosedMonthLink />
    </>
  );
}

/** La tarjeta se abre: ahí se compara y se paga su corte. */
function CreditCardRow({ account }: { account: Account }) {
  const { id, name, balanceCents, paymentDueDate } = account;
  const isOverdue = paymentDueDate !== null && paymentDueDate < useToday();
  const dueText = isOverdue ? "La fecha para pagar era el" : "Paga antes del";
  return (
    <li className="border-b last:border-0">
      <Link
        to={cardPath(id)}
        className="flex min-h-18 items-center justify-between gap-4 transition-opacity active:opacity-55"
      >
        <RowText
          title={name}
          detail={paymentDueDate ? `${dueText} ${shortDate(paymentDueDate)}` : undefined}
        />{" "}
        <span className="flex shrink-0 items-center gap-1.5 font-medium">
          {formatMoney(balanceCents)}
          <ChevronRight
            aria-hidden
            className="size-[18px] text-muted-foreground"
            strokeWidth={1.8}
          />
        </span>
      </Link>
    </li>
  );
}

function BalancesSkeleton() {
  return (
    <Loading label="Cargando cuentas">
      <div className="pt-9 pb-7">
        <div className="flex h-[53px] items-center">
          <Skeleton className="h-9 w-60 max-w-full" />
        </div>
        <div className="mt-1.5 flex h-[23px] items-center">
          <Skeleton className="h-3.5 w-64 max-w-full" />
        </div>
      </div>
      <SkeletonRows count={6} className="h-15 last:border-0" />
    </Loading>
  );
}
