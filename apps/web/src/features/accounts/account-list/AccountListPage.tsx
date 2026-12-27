import type { Account, ListedAccount } from "contract";
import { Plus } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { useActionNotice } from "@/core/notice/ActionNoticeProvider";
import { CaptureCircle } from "@/features/templates/components/CaptureCircle";
import { UnsentNote } from "@/features/templates/outbox/components/UnsentNote";
import {
  ClosingCircle,
  ClosingStatus,
  EarlierClosedMonth,
} from "@/features/closings/components/ClosingEntry";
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
import { archiveQuestion } from "@/shared/utils/archive-question";
import { combineQueries } from "@/shared/utils/combine-queries";
import { formatMoney } from "@/shared/utils/money";
import { accountLook } from "../account-look.ts";
import { ACCOUNTS_PATH, NEW_ACCOUNT_PATH } from "../account-paths.ts";
import { useAccountActions } from "../api/useAccountActions.ts";
import { useAccountsToday } from "../api/useAccountsToday.ts";
import { AccountSheet } from "./components/AccountSheet.tsx";
import { CreditCardRow } from "./components/CreditCardRow.tsx";
import { visibleAccounts } from "../visible-accounts.ts";

export function AccountListPage() {
  return (
    <Screen title="Cuentas">
      <Balances />
    </Screen>
  );
}

function Balances() {
  const query = useAccountsToday();
  const { error, ...retry } = combineQueries([query]);
  const visible = error ? undefined : query.data && visibleAccounts(query.data);
  const isEmpty = visible && visible.money.length + visible.cards.length === 0;

  function content() {
    if (error) return <LoadError error={error} {...retry} />;
    if (!visible) {
      return (
        <Loading label="Cargando cuentas">
          <div className="lg:w-[calc(50%-16px)]">
            <Skeleton className="mx-2 mt-6 mb-3 h-4 w-24" />
            <SkeletonRows count={5} detail icon />
          </div>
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
    // El ancho se pide desde el inicio: así nada se mueve al llegar las cuentas.
    <div data-wide className="contents">
      {!error && !isEmpty && (
        <div className="px-2 pt-2">
          <p className="text-md text-muted-foreground">Lo que tienes, ya sin lo que debes</p>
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
    </div>
  );
}

function AccountSections({ money, cards }: { money: Account[]; cards: ListedAccount[] }) {
  const { sheet, open, close, closeThen } = useSheet();
  const actions = useAccountActions();
  const notice = useActionNotice();
  const opened = money.find(({ id }) => id === sheet);
  const asked = money.find(({ id }) => archiveSheet(id) === sheet);

  const archive = ({ id, name }: Account) =>
    void notice.start({
      key: `archive:${id}`,
      running: "Archivando…",
      done: `Se archivó «${name}»`,
      failed: `No se archivó «${name}».`,
      run: () => actions.setArchived(id, true),
      undo: () => actions.setArchived(id, false),
    });

  return (
    <>
      <div className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-8">
        {cards.length > 0 && (
          <Section title="Tarjetas de crédito">
            <ul className="grid gap-2">
              {cards.map((account) => (
                <CreditCardRow key={account.id} account={account} />
              ))}
            </ul>
          </Section>
        )}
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
      </div>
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
  "-mx-4 flex min-h-18 w-[calc(100%+32px)] items-center gap-3 rounded-card px-3.5 text-left transition-opacity active:opacity-55";

function AccountRow({ account, detail }: { account: Account; detail: string }) {
  return (
    <>
      <IconCircle icon={accountLook(account).icon} />
      <RowText title={account.name} detail={detail} />{" "}
      <span className="shrink-0 font-medium">{formatMoney(account.balanceCents)}</span>
    </>
  );
}
