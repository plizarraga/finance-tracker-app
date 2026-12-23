import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ClosingHint, Movement } from "contract";
import { addDays, monthEnd } from "contract";
import { useState } from "react";
import { useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import { categoriesQuery } from "@/features/categories/api/categories.queries";
import { accountMovementsQuery } from "@/features/movements/api/movements.queries";
import { useNames } from "@/features/movements/api/useNames";
import { CategorySheet } from "@/features/movements/components/CategorySheet";
import { describeMovement } from "@/features/movements/utils/describe-movement";
import { OTHER_PATH, type OtherState } from "@/features/templates/template-paths";
import { LoadError } from "@/shared/components/LoadError";
import { Loading } from "@/shared/components/Loading";
import { SkeletonRows } from "@/shared/components/SkeletonRows";
import { combineQueries } from "@/shared/utils/combine-queries";
import { monthName } from "@/shared/utils/dates";
import { formatMoney } from "@/shared/utils/money";
import { closingListQuery } from "../../api/closings.queries.ts";
import { hintsQuery } from "../../api/closing-writes.ts";
import type { ClosingRow, ClosingView } from "../../api/useClosing.ts";
import { useClosingNotes } from "../../api/useClosingNotes.ts";
import { useCorrections } from "../../api/useCorrections.ts";
import { closingPath } from "../../closing-paths.ts";
import { lastClosedMonth } from "../../utils/closing-month.ts";
import { missingMovement } from "../../utils/difference.ts";
import { hintQuestion, pendingHint } from "../../utils/hint-question.ts";
import type { SheetProps } from "./AccountCheck.tsx";
import { ConfirmSheet } from "./ConfirmSheet.tsx";
import { MovementsToTick } from "./MovementsToTick.tsx";
import { PendingMovements } from "./PendingMovements.tsx";

type Props = SheetProps & { view: ClosingView; row: ClosingRow };

/** De dónde puede venir la diferencia: primero una pista, y siempre la lista de la cuenta. */
export function Difference({ view, row, sheet, onOpenSheet, onCloseSheet }: Props) {
  const { month, today, isConfirmed } = view;
  const { account } = row;
  const differenceCents = row.differenceCents ?? 0;
  const key = { month, accountId: account.id, today };
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const notes = useClosingNotes(month, account.id);
  const corrections = useCorrections(key, row);
  const hints = useQuery({ ...hintsQuery(queryClient, key, row), enabled: isConfirmed });
  const categories = useQuery(categoriesQuery);
  const { names, queries } = useNames();
  const closings = useQuery(closingListQuery);

  const [hasPrevious, setHasPrevious] = useState(false);
  const monthStart = `${month}-01`;
  const previous = addDays(monthStart, -1).slice(0, 7);
  const from = [hasPrevious ? `${previous}-01` : monthStart, account.openingDate].sort().at(-1);
  const movements = useQuery(accountMovementsQuery(account.id, from ?? monthStart));
  const { error, ...retry } = combineQueries([movements, ...queries]);
  // Un mes cerrado ya cuadró y no se puede tocar: buscar ahí no sirve.
  const canSeePrevious =
    !hasPrevious &&
    account.openingDate < monthStart &&
    closings.data !== undefined &&
    (lastClosedMonth(closings.data) ?? "") < previous;

  const isSearching = hints.isFetching || !names;
  const pending =
    isConfirmed && !isSearching
      ? pendingHint(hints.data ?? [], notes.discarded, account)
      : undefined;
  const question = pending && names && hintQuestion(pending.hint, { account, names, today });

  function apply(hint: ClosingHint) {
    if (hint.kind === "yield") {
      if (hint.action.categoryId) corrections.addYield(hint.action, hint.action.categoryId);
      else onOpenSheet("yield");
      return;
    }
    const { action } = hint;
    const movement = hint.movements.find(({ id }) => id === action.movementId);
    if (!movement || !names) return;
    const { title } = describeMovement(movement, names);
    if (action.type === "delete") corrections.remove(movement, title);
    else if (action.type === "move") corrections.move(movement, action.field, title);
    else corrections.markPending(movement, title);
  }

  function addMissing() {
    const state: OtherState = {
      start: {
        ...missingMovement(account, differenceCents),
        returnTo: closingPath(month, account.id),
        cutoff: {
          date: monthEnd(month),
          note: `Si fue en ${monthName(month).toLowerCase()}, cambia la fecha.`,
        },
      },
    };
    void navigate(OTHER_PATH, { state });
  }

  function list() {
    if (error && !(movements.data && names)) return <LoadError error={error} {...retry} />;
    if (!movements.data || !names) {
      return (
        <Loading label="Cargando movimientos">
          <SkeletonRows count={5} />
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
          seen={notes.seen}
          onToggle={notes.toggleSeen}
          onPending={account.kind === "cash" ? undefined : corrections.markPending}
          isDisabled={!isConfirmed}
        />
        {canSeePrevious && (
          <Button variant="text" className="mt-2 -ml-4" onClick={() => setHasPrevious(true)}>
            Ver también {monthName(previous).toLowerCase()}
          </Button>
        )}
      </>
    );
  }

  return (
    <>
      {isConfirmed && isSearching && (
        <p role="status" className="mt-5 text-secondary-foreground">
          Buscando qué puede ser…
        </p>
      )}
      {pending && question && (
        <section aria-label="Una pista" className="mt-6">
          <p className="font-semibold text-heading wrap-anywhere">{question.title}</p>
          {question.detail && (
            <p className="mt-1 leading-[1.4] text-secondary-foreground wrap-anywhere">
              {question.detail}
            </p>
          )}
          <div className="mt-5 flex flex-wrap gap-3">
            <Button
              variant="primary"
              className="h-auto min-h-14 w-auto max-w-full px-7 py-2 whitespace-normal"
              onClick={() => apply(pending.hint)}
            >
              {question.confirm}
            </Button>
            <Button variant="text" className="h-14" onClick={() => notes.discard(pending.id)}>
              {pending.hint.kind === "yield" ? "No fue eso" : "No es ese"}
            </Button>
          </div>
        </section>
      )}
      <div className="mt-10">
        <PendingMovements view={view} row={row} movements={movements.data} />
        {list()}
      </div>
      <div className="mt-8 flex flex-col items-start gap-2">
        <Button
          variant={pending ? "outline" : "primary"}
          className={pending ? "h-14 px-7" : "sm:w-80"}
          disabled={!isConfirmed}
          onClick={addMissing}
        >
          Agregar el que falta
        </Button>
        <Button
          variant="text"
          className="-ml-4 h-auto min-h-12 py-2 text-left whitespace-normal"
          disabled={!isConfirmed}
          onClick={() => onOpenSheet("adjustment")}
        >
          No lo encuentro: registrar un ajuste de {formatMoney(Math.abs(differenceCents))}
        </Button>
      </div>
      {sheet === "adjustment" && (
        <ConfirmSheet
          title={`¿Registrar un ajuste de ${formatMoney(Math.abs(differenceCents))}?`}
          message={`La app quedará igual que ${account.kind === "cash" ? "tu efectivo" : account.name}. No cuenta como gasto ni ingreso: si después encuentras lo que era, borra el ajuste y regístralo.`}
          confirm="Registrar ajuste"
          running="Registrando…"
          isDisabled={!isConfirmed}
          onConfirm={async () => corrections.addAdjustment()}
          onClose={onCloseSheet}
        />
      )}
      {sheet === "yield" && pending?.hint.kind === "yield" && categories.data && (
        <CategorySheet
          kind="income"
          categories={categories.data}
          today={today}
          selected=""
          onSelect={(id) => {
            if (pending.hint.kind === "yield") corrections.addYield(pending.hint.action, id);
          }}
          onClose={onCloseSheet}
        />
      )}
    </>
  );
}
