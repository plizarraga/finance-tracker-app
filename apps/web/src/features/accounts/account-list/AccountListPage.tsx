import { useQuery } from "@tanstack/react-query";
import type { Account } from "contract";
import { Plus, Settings } from "lucide-react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useActionNotice } from "@/core/notice/ActionNoticeProvider";
import { CaptureCircle } from "@/features/templates/components/CaptureCircle";
import { UnsentNote } from "@/features/templates/outbox/components/UnsentNote";
import { cardPath } from "@/features/cards/card-paths";
import {
  ClosingCircle,
  ClosingStatus,
  EarlierClosedMonth,
} from "@/features/closings/components/ClosingEntry";
import { SETTINGS_PATH } from "@/features/settings/settings-path";
import { ActionCircle, ActionCircles } from "@/shared/components/ActionCircles";
import { BigTotal } from "@/shared/components/BigTotal";
import { Card } from "@/shared/components/Card";
import { ConfirmSheet } from "@/shared/components/ConfirmSheet";
import { EmptyState } from "@/shared/components/EmptyState";
import { IconCircle } from "@/shared/components/IconCircle";
import { Loading } from "@/shared/components/Loading";
import { LoadError } from "@/shared/components/LoadError";
import { RowText } from "@/shared/components/RowText";
import { Screen } from "@/shared/components/Screen";
import { Section } from "@/shared/components/Section";
import { SkeletonRows } from "@/shared/components/SkeletonRows";
import { useSheet } from "@/shared/hooks/useSheet";
import { useToday } from "@/shared/hooks/useToday";
import { archiveQuestion } from "@/shared/utils/archive-question";
import { combineQueries } from "@/shared/utils/combine-queries";
import { shortDate } from "@/shared/utils/dates";
import { formatMoney } from "@/shared/utils/money";
import { accountLook } from "../account-look.ts";
import { ACCOUNTS_PATH, NEW_ACCOUNT_PATH } from "../account-paths.ts";
import { accountsQuery } from "../api/accounts.queries.ts";
import { useAccountActions } from "../api/useAccountActions.ts";
import { AccountSheet } from "./components/AccountSheet.tsx";
import { visibleAccounts } from "../visible-accounts.ts";

export function AccountListPage() {
  // En la computadora ya está en la barra de arriba.
  const settings = (
    <Button asChild variant="icon" className="lg:hidden">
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
  const visible = error ? undefined : query.data && visibleAccounts(query.data);
  const isEmpty = visible && visible.money.length + visible.cards.length === 0;

  function content() {
    if (error) return <LoadError error={error} {...retry} />;
    if (!visible) {
      return (
        <Loading label="Cargando cuentas">
          <Skeleton className="mx-2 mt-7 mb-3 h-4 w-24" />
          <SkeletonRows count={5} detail icon />
        </Loading>
      );
    }
    if (isEmpty) {
      return (
        <EmptyState title="Aún no hay cuentas">Aquí vas a ver el saldo de cada una.</EmptyState>
      );
    }
    return <AccountSections money={visible.money} cards={visible.cards} />;
  }

  return (
    <>
      {!error && !isEmpty && (
        <div className="px-2 pt-2">
          <p className="text-[15px] text-muted-foreground">Lo que tienes, ya sin lo que debes</p>
          {visible ? (
            <BigTotal cents={visible.totalCents} />
          ) : (
            <div className="flex h-[53px] items-center">
              <Skeleton className="h-9 w-60 max-w-full" />
            </div>
          )}
        </div>
      )}
      <UnsentNote />
      {/* Siempre las mismas: si se cambiaran al llegar los saldos, se perdería el toque de ese momento. */}
      <ActionCircles>
        <ActionCircle to={NEW_ACCOUNT_PATH} icon={Plus} label="Nueva cuenta" isPrimary />
        <CaptureCircle type="transfer" returnTo={ACCOUNTS_PATH} />
        <ClosingCircle />
      </ActionCircles>
      <ClosingStatus accounts={query.data} />
      {content()}
      <EarlierClosedMonth />
    </>
  );
}

function AccountSections({ money, cards }: { money: Account[]; cards: Account[] }) {
  const { sheet, open, close, closeThen } = useSheet();
  const actions = useAccountActions();
  const notice = useActionNotice();
  const opened = money.find(({ id }) => id === sheet);
  const asked = money.find(({ id }) => archiveSheet(id) === sheet);

  const archive = ({ id, name }: Account) =>
    void notice.start({
      key: `archive:${id}`,
      running: "Archivando…",
      done: `Se archivó ${name}`,
      failed: `No se archivó ${name}.`,
      run: () => actions.setArchived(id, true),
      undo: () => actions.setArchived(id, false),
    });

  return (
    <>
      {money.length > 0 && (
        <Section title="Tu dinero">
          <ul className="grid gap-2">
            {money.map((account) => (
              <Card as="li" key={account.id}>
                <button
                  type="button"
                  aria-haspopup="dialog"
                  className={ROW}
                  onClick={() => open(account.id)}
                >
                  <AccountRow account={account} detail={accountLook(account).detail} />
                </button>
              </Card>
            ))}
          </ul>
        </Section>
      )}
      {cards.length > 0 && (
        <Section title="Tarjetas de crédito">
          <ul className="grid gap-2">
            {cards.map((account) => (
              <CreditCardRow key={account.id} account={account} />
            ))}
          </ul>
        </Section>
      )}
      {opened && (
        <AccountSheet
          account={opened}
          onArchive={() => open(archiveSheet(opened.id), { replace: true })}
          onClose={close}
        />
      )}
      {asked && (
        <ConfirmSheet
          {...archiveQuestion(asked.name)}
          action="Archivar cuenta"
          onConfirm={() => closeThen(() => archive(asked))}
          onClose={close}
        />
      )}
    </>
  );
}

/** La hoja que pregunta si se archiva esa cuenta. */
const archiveSheet = (id: string) => `archive:${id}`;

const ROW =
  "-mx-4 flex min-h-[70px] w-[calc(100%+32px)] items-center gap-3 rounded-card px-3.5 text-left transition-opacity active:opacity-55";

function AccountRow({ account, detail }: { account: Account; detail: string }) {
  return (
    <>
      <IconCircle icon={accountLook(account).icon} />
      <RowText title={account.name} detail={detail} />{" "}
      <span className="shrink-0 font-medium">{formatMoney(account.balanceCents)}</span>
    </>
  );
}

/** La tarjeta se abre: ahí se compara y se paga su corte. */
function CreditCardRow({ account }: { account: Account }) {
  const { id, paymentDueDate } = account;
  const isOverdue = paymentDueDate !== null && paymentDueDate < useToday();
  const dueText = isOverdue ? "La fecha para pagar era el" : "Paga antes del";
  return (
    <Card as="li">
      <Link to={cardPath(id)} className={ROW}>
        <AccountRow
          account={account}
          detail={
            paymentDueDate ? `${dueText} ${shortDate(paymentDueDate)}` : accountLook(account).detail
          }
        />
      </Link>
    </Card>
  );
}
