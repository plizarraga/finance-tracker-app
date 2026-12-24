import { useQuery, useQueryClient } from "@tanstack/react-query";
import { isReconciled } from "contract";
import { type ReactNode, useEffect, useRef } from "react";
import { useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cardQuery } from "@/features/cards/api/cards.queries";
import { cardLimitPath } from "@/features/cards/card-paths";
import { LoadError } from "@/shared/components/LoadError";
import { Loading } from "@/shared/components/Loading";
import { useFrozen } from "@/shared/hooks/useFrozen";
import { fullDate } from "@/shared/utils/dates";
import { formatMoney } from "@/shared/utils/money";
import { checkAccount } from "../../api/closing-writes.ts";
import { type ClosingRow, type ClosingView, checkKey } from "../../api/useClosing.ts";
import { useClosingNotes } from "../../api/useClosingNotes.ts";
import { useHint } from "../../api/useHint.ts";
import { amountQuestion } from "../../utils/account-texts.ts";
import type { Sheets } from "@/shared/hooks/useSheet";
import { differenceText, unexplainedText } from "../../utils/difference.ts";
import { mustAnswer } from "../../utils/progress.ts";
import { AmountAnswer } from "./AmountAnswer.tsx";
import { Difference } from "./Difference.tsx";
import { PendingMovements } from "./PendingMovements.tsx";
import { StepHeading } from "./StepHeading.tsx";

type Props = {
  view: ClosingView;
  row: ClosingRow;
  sheets: Sheets;
  /** Qué sigue cuando esta cuenta cuadra. */
  goOn: ReactNode;
};

/** Cuánto hay hoy en una cuenta y si coincide con lo registrado. */
export function AccountCheck({ view, row, goOn, sheets }: Props) {
  const { today, isConfirmed, refresh } = view;
  const { account, answeredCents, answeredDate, differenceCents, answerReconciled } = row;
  const queryClient = useQueryClient();
  const notes = useClosingNotes(view.month, account.id);
  const isCredit = account.kind === "credit";
  const card = useQuery({ ...cardQuery(account.id, today), enabled: isCredit });
  // Al cambiar el día se pide otra vez: hasta que llegue, o si falla, se queda la de ayer y lo que se teclea.
  const shownCard = useFrozen(card.data, card.data === undefined);

  if (isCredit && !shownCard) {
    return card.error ? (
      <>
        <StepHeading>{account.name}</StepHeading>
        <LoadError
          error={card.error}
          isRetrying={card.isFetching}
          onRetry={() => void card.refetch()}
        />
      </>
    ) : (
      <Loading label={`Cargando ${account.name}`}>
        <Skeleton className="h-8 w-80 max-w-full" />
        <Skeleton className="mt-5 h-20 w-full rounded-card" />
      </Loading>
    );
  }
  if (isCredit && shownCard?.limitCents === null) return <MissingLimit account={account} />;

  const isOld = answeredDate !== null && answeredDate < today;
  const isAsking = mustAnswer(row, today);
  const mustAskAgain = isAsking && answeredCents !== null;
  const pendingIds = (isAsking && notes.pendingIds) || row.pendingIds;
  const answeredDay = answeredDate && fullDate(answeredDate, today);

  function whyAgain() {
    if (!mustAskAgain) return undefined;
    const amount = formatMoney(answeredCents ?? 0);
    if (!answerReconciled) {
      return `El ${answeredDay} respondiste ${amount} y en ese momento no cuadraba. Escribe cuánto hay hoy.`;
    }
    const when = isOld ? `El ${answeredDay} cuadraba` : "Cuadraba";
    return `${when} con ${amount}, pero después hubo cambios. Escribe cuánto hay hoy.`;
  }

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
    return <DifferenceVerdict view={view} row={row} cents={differenceCents} />;
  }

  const answer = (
    <AmountAnswer
      // Volver a preguntar empieza en blanco: el monto de antes ya no vale.
      key={mustAskAgain ? "again" : "answer"}
      question={amountQuestion(account)}
      note={whyAgain()}
      answeredCents={mustAskAgain ? null : answeredCents}
      isOld={isOld}
      canBeNegative={account.kind !== "cash"}
      onAnswer={(cents) =>
        checkAccount(queryClient, checkKey(view, row), { answeredCents: cents, pendingIds })
      }
      verdict={verdict()}
    >
      {!isConfirmed && refresh.error && !refresh.isRetrying ? (
        <LoadError {...refresh} />
      ) : isReconciled(row, today) ? (
        <>
          <div className="mt-8">{goOn}</div>
          {!isOld && <PendingMovements view={view} row={row} />}
        </>
      ) : (
        <Difference view={view} row={row} sheets={sheets} />
      )}
    </AmountAnswer>
  );
  return (
    <>
      {answer}
      {isAsking && <PendingMovements view={view} row={{ ...row, pendingIds }} />}
    </>
  );
}

/** Por cuánto no cuadra. Si puede ser un pendiente que ya apareció, no dice que falte registrar algo. */
function DifferenceVerdict({ view, row, cents }: Pick<Props, "view" | "row"> & { cents: number }) {
  const { isSearching, offered } = useHint(view, row);
  const mayHaveAppeared = isSearching
    ? row.pendingIds.length > 0
    : offered?.hint.kind === "appeared";
  return (
    <Verdict
      {...(mayHaveAppeared ? unexplainedText(cents) : differenceText(row.account.kind, cents))}
    />
  );
}

function Verdict({ title, detail }: { title: string; detail?: string | undefined }) {
  return (
    <div className="mt-6 px-2">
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
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  return (
    <>
      <StepHeading ref={heading}>{`Falta el límite de «${account.name}»`}</StepHeading>
      <p className="mt-1.5 mb-8 px-2 leading-[1.4] text-secondary-foreground">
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
