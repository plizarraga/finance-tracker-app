import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import { cardQuery } from "@/features/cards/api/cards.queries";
import { cardLimitPath } from "@/features/cards/card-paths";
import { LoadError } from "@/shared/components/LoadError";
import { fullDate } from "@/shared/utils/dates";
import { formatMoney } from "@/shared/utils/money";
import { checkAccount } from "../../api/closing-writes.ts";
import type { ClosingRow, ClosingView } from "../../api/useClosing.ts";
import { amountQuestion } from "../../utils/account-texts.ts";
import { differenceText } from "../../utils/difference.ts";
import { isReconciled } from "../../utils/progress.ts";
import { AmountAnswer } from "./AmountAnswer.tsx";
import { Difference } from "./Difference.tsx";
import { PendingMovements } from "./PendingMovements.tsx";
import { StepHeading } from "./StepHeading.tsx";

export type SheetProps = {
  sheet: string | undefined;
  onOpenSheet: (name: string) => void;
  onCloseSheet: () => void;
};

type Props = SheetProps & {
  view: ClosingView;
  row: ClosingRow;
  /** Qué sigue cuando esta cuenta cuadra. */
  goOn: ReactNode;
};

/** Cuánto hay hoy en una cuenta y si coincide con lo registrado. */
export function AccountCheck({ view, row, goOn, ...sheets }: Props) {
  const { month, today, isConfirmed, refresh } = view;
  const { account, answeredCents, answeredDate, pendingIds, differenceCents } = row;
  const queryClient = useQueryClient();
  const isCredit = account.kind === "credit";
  const card = useQuery({ ...cardQuery(account.id, today), enabled: isCredit });
  const key = { month, accountId: account.id, today };

  if (isCredit && card.data?.limitCents === null) return <MissingLimit account={account} />;

  // Con días de por medio, una diferencia ya no dice qué falta: hay que volver a ver el banco.
  const isOld = answeredDate !== null && answeredDate < today;
  const mustAskAgain = isOld && !isReconciled(row);
  const answeredDay = answeredDate && fullDate(answeredDate, today);

  function verdict() {
    if (!isConfirmed) return <Verdict title="Volviendo a comprobar…" />;
    if (differenceCents === null) return null;
    if (differenceCents === 0) {
      return (
        <Verdict
          title="Cuadra al centavo"
          detail={isOld ? `Con lo que había el ${answeredDay}.` : undefined}
        />
      );
    }
    return <Verdict {...differenceText(account.kind, differenceCents)} />;
  }

  return (
    <AmountAnswer
      question={amountQuestion(account)}
      note={
        mustAskAgain && answeredCents !== null
          ? `El ${answeredDay} respondiste ${formatMoney(answeredCents)} y no cuadró. Escribe cuánto hay hoy.`
          : undefined
      }
      answeredCents={mustAskAgain ? null : answeredCents}
      isOld={isOld}
      canBeNegative={account.kind !== "cash"}
      onAnswer={(cents) => checkAccount(queryClient, key, { answeredCents: cents, pendingIds })}
      verdict={verdict()}
    >
      {!isConfirmed && refresh.error && !refresh.isRetrying ? (
        <LoadError {...refresh} />
      ) : isReconciled(row) ? (
        <>
          <div className="mt-8">{goOn}</div>
          {!isOld && <PendingMovements view={view} row={row} movements={undefined} />}
        </>
      ) : (
        <Difference view={view} row={row} {...sheets} />
      )}
    </AmountAnswer>
  );
}

function Verdict({ title, detail }: { title: string; detail?: string | undefined }) {
  return (
    <div className="mt-8">
      <p className="text-[22px] leading-tight font-semibold tracking-[-0.3px] text-heading">
        {title}
      </p>
      {detail && <p className="mt-1.5 leading-[1.4] text-secondary-foreground">{detail}</p>}
    </div>
  );
}

/** Sin límite no se sabe cuánto se debe a partir del crédito disponible. */
function MissingLimit({ account }: { account: ClosingRow["account"] }) {
  const navigate = useNavigate();
  return (
    <>
      <StepHeading>{`Falta el límite de ${account.name}`}</StepHeading>
      <p className="mt-1.5 mb-8 leading-[1.4] text-secondary-foreground">
        Con el límite y tu crédito disponible se sabe cuánto debes.
      </p>
      <Button
        variant="primary"
        className="sm:w-80"
        onClick={() => void navigate(cardLimitPath(account.id))}
      >
        Capturar el límite
      </Button>
    </>
  );
}
