import { useQuery } from "@tanstack/react-query";
import { type ClosingHint, type Movement, MOVEMENT_TYPE_LABELS, monthEnd } from "contract";
import { useState } from "react";
import { useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import { categoriesQuery } from "@/features/categories/api/categories.queries";
import { accountMovementsQuery } from "@/features/movements/api/movements.queries";
import { useNames } from "@/features/movements/api/useNames";
import { CategorySheet } from "@/features/movements/components/CategorySheet";
import { describeMovement } from "@/features/movements/utils/describe-movement";
import { BLANK_CAPTURE_PATH, type BlankCaptureState } from "@/features/templates/template-paths";
import { Card } from "@/shared/components/Card";
import { ConfirmSheet } from "@/shared/components/ConfirmSheet";
import { LoadError } from "@/shared/components/LoadError";
import { Loading } from "@/shared/components/Loading";
import { SkeletonRows } from "@/shared/components/SkeletonRows";
import { combineQueries } from "@/shared/utils/combine-queries";
import { fullDate, monthName } from "@/shared/utils/dates";
import { formatMoney } from "@/shared/utils/money";
import { closingListQuery } from "../../api/closings.queries.ts";
import { type ClosingRow, type ClosingView, checkKey } from "../../api/useClosing.ts";
import { useClosingNotes } from "../../api/useClosingNotes.ts";
import { useCorrections } from "../../api/useCorrections.ts";
import { useHint } from "../../api/useHint.ts";
import { closingPath } from "../../closing-paths.ts";
import { lastClosedMonth, previousMonth } from "../../utils/closing-month.ts";
import { missingMovement } from "../../utils/difference.ts";
import { hintQuestion } from "../../utils/hint-question.ts";
import type { Sheets } from "@/shared/hooks/useSheet";
import { ActionSheet } from "@/shared/components/ActionSheet";
import { MovementsToTick } from "./MovementsToTick.tsx";
import { PendingMovements } from "./PendingMovements.tsx";
import { RetryLine } from "./RetryLine.tsx";

type Props = { view: ClosingView; row: ClosingRow; sheets: Sheets };

/** De dónde puede venir la diferencia: primero una pista, y siempre la lista de la cuenta. */
export function Difference({ view, row, sheets }: Props) {
  const { month, today, isConfirmed } = view;
  const { account } = row;
  const { sheet, open, close, closeThen } = sheets;
  const differenceCents = row.differenceCents ?? 0;
  const key = checkKey(view, row);
  const navigate = useNavigate();
  const notes = useClosingNotes(month, account.id);
  const corrections = useCorrections(key, row);
  const { hints, isSearching, offered } = useHint(view, row);
  const categories = useQuery(categoriesQuery);
  const { names, queries } = useNames();
  const closings = useQuery(closingListQuery);

  /** Lo que se confirma en su hoja. Aparte de la pista, que se va mientras se borra. */
  const [toDelete, setToDelete] = useState<{ movement: Movement; title: string }>();
  const [hasPrevious, setHasPrevious] = useState(false);
  const monthStart = `${month}-01`;
  const previous = previousMonth(month);
  const from = [hasPrevious ? `${previous}-01` : monthStart, account.openingDate].sort().at(-1);
  const movements = useQuery(accountMovementsQuery(account.id, from ?? monthStart));
  const { error, ...retry } = combineQueries([movements, ...queries]);
  // Un mes cerrado ya cuadró y no se puede tocar: buscar ahí no sirve.
  const hasMoreBefore = !hasPrevious && account.openingDate < monthStart;
  const canSeePrevious =
    hasMoreBefore &&
    closings.data !== undefined &&
    (lastClosedMonth(closings.data) ?? "") < previous;

  const question = offered && names && hintQuestion(offered.hint, { account, names, today });

  function apply(hint: ClosingHint) {
    if (hint.kind === "yield") {
      if (hint.action.categoryId) corrections.addYield(hint.action, hint.action.categoryId);
      else open("yield");
      return;
    }
    const { action } = hint;
    const movement = hint.movements.find(({ id }) => id === action.movementId);
    if (!movement || !names) return;
    const { title } = describeMovement(movement, names);
    if (action.type === "delete") {
      setToDelete({ movement, title });
      open("delete");
    } else if (action.type === "move") corrections.move(movement, action.field, title);
    else if (action.type === "unmark_pending") corrections.unmarkPending(movement.id, title);
    else corrections.markPending(movement, title);
  }

  function addMissing() {
    const state: BlankCaptureState = {
      start: {
        ...missingMovement(account, differenceCents),
        returnTo: closingPath(month, account.id),
        cutoff: {
          date: monthEnd(month),
          note: `Si fue en ${monthName(month).toLowerCase()}, cambia la fecha.`,
        },
      },
    };
    void navigate(BLANK_CAPTURE_PATH, { state });
  }

  function list() {
    if (error && !(movements.data && names)) return <LoadError error={error} {...retry} />;
    if (!movements.data || !names) {
      return (
        <Loading label="Cargando movimientos">
          <SkeletonRows count={5} detail />
        </Loading>
      );
    }
    const isPending = ({ id }: Movement) => row.pendingIds.includes(id);
    return (
      <>
        <MovementsToTick
          account={account}
          movements={movements.data.filter((one) => one.date <= today && !isPending(one))}
          names={names}
          today={today}
          seen={notes.seen}
          onToggle={notes.toggleSeen}
          onPending={account.kind === "cash" ? undefined : corrections.markPending}
          isDisabled={!isConfirmed}
        />
        {canSeePrevious && (
          <Button variant="text" className="mt-2 self-start" onClick={() => setHasPrevious(true)}>
            Ver también {monthName(previous).toLowerCase()}
          </Button>
        )}
        {hasMoreBefore && !closings.data && closings.error && (
          <RetryLine
            className="mt-2"
            message={`No se pudo saber si ${monthName(previous).toLowerCase()} se puede revisar.`}
            isRetrying={closings.isFetching}
            onRetry={() => void closings.refetch()}
          />
        )}
      </>
    );
  }

  return (
    <>
      {isConfirmed && isSearching && (
        <p role="status" className="mt-4 px-2 text-secondary-foreground">
          Buscando qué puede ser…
        </p>
      )}
      {isConfirmed && !isSearching && hints.error && !hints.data && (
        <RetryLine
          className="mt-4"
          message="No se pudo buscar qué puede ser."
          isRetrying={hints.isFetching}
          onRetry={() => void hints.refetch()}
        />
      )}
      {offered && question && (
        <Card role="region" aria-label="Una pista" className="mt-6 py-5">
          <div>
            <p className="font-semibold text-heading wrap-anywhere">{question.title}</p>
            {question.detail && (
              <p className="mt-1 leading-[1.4] text-secondary-foreground wrap-anywhere">
                {question.detail}
              </p>
            )}
            <div className="mt-4 flex flex-wrap gap-3">
              <Button
                variant={offered.hint.kind === "duplicate" ? "destructive" : "primary"}
                className="h-auto min-h-14 w-auto max-w-full px-7 py-2 whitespace-normal"
                onClick={() => apply(offered.hint)}
              >
                {question.confirm}
              </Button>
              <Button variant="text" className="h-14" onClick={() => notes.discard(offered.id)}>
                {offered.hint.kind === "yield" ? "No fue eso" : "No es ese"}
              </Button>
            </div>
          </div>
        </Card>
      )}
      <PendingMovements view={view} row={row} />
      {list()}
      <div className="mt-8 flex flex-col items-start gap-2">
        <Button
          variant={offered ? "outline" : "primary"}
          className={offered ? "h-14 px-7" : "sm:w-80"}
          disabled={!isConfirmed}
          onClick={addMissing}
        >
          Registrar el que falta
        </Button>
        <Button
          variant="text"
          className="h-auto min-h-12 py-2 text-left whitespace-normal"
          disabled={!isConfirmed}
          onClick={() => open("adjustment")}
        >
          No lo encuentro: registrar un ajuste de {formatMoney(Math.abs(differenceCents))}
        </Button>
      </div>
      {sheet === "delete" && toDelete && (
        <ConfirmSheet
          title={`¿Borrar «${toDelete.title}»?`}
          consequence={`Se borra el de ${formatMoney(toDelete.movement.cents)} del ${fullDate(toDelete.movement.date, today)}. El otro se queda.`}
          action={`Borrar ${MOVEMENT_TYPE_LABELS[toDelete.movement.type].toLowerCase()}`}
          onConfirm={() => closeThen(() => corrections.remove(toDelete.movement, toDelete.title))}
          onClose={close}
        />
      )}
      {sheet === "adjustment" && (
        <ActionSheet
          title={`¿Registrar un ajuste de ${formatMoney(Math.abs(differenceCents))}?`}
          message={`La app va a quedar igual que ${account.kind === "cash" ? "tu efectivo" : `«${account.name}»`}. No cuenta como gasto ni ingreso: si después encuentras lo que era, borra el ajuste y regístralo.`}
          confirm="Registrar ajuste"
          running="Registrando…"
          isDisabled={!isConfirmed}
          onConfirm={corrections.addAdjustment}
          onClose={close}
        />
      )}
      {sheet === "yield" && offered?.hint.kind === "yield" && categories.data && (
        <CategorySheet
          kind="income"
          categories={categories.data}
          today={today}
          selected=""
          onSelect={(id) => {
            if (offered.hint.kind === "yield") corrections.addYield(offered.hint.action, id);
          }}
          onClose={close}
        />
      )}
    </>
  );
}
