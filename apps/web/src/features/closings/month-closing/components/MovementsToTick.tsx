import type { Account, Movement } from "contract";
import { Check } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Amount } from "@/features/movements/components/Amount";
import { movementPath, type MovementLinkState } from "@/features/movements/movement-paths";
import { describeMovement, type Names } from "@/features/movements/utils/describe-movement";
import { cn } from "@/shared/utils/cn";
import { shortDate } from "@/shared/utils/dates";
import { listInstruction, listTitle } from "../../utils/account-texts.ts";

type Props = {
  account: Account;
  movements: Movement[];
  names: Names;
  seen: string[];
  onToggle: (id: string) => void;
  /** Apartar uno que el banco no muestra. Sin esto, la cuenta no tiene banco que lo muestre. */
  onPending: ((movement: Movement, title: string) => void) | undefined;
  isDisabled: boolean;
};

/** Marcar solo ayuda a buscar: lo que queda sin marcar es lo que no está en el banco. */
export function MovementsToTick(props: Props) {
  const { account, movements, names, seen, onToggle, onPending, isDisabled } = props;
  const [onlyUnseen, setOnlyUnseen] = useState(false);
  const unseen = movements.filter(({ id }) => !seen.includes(id));
  const shown = onlyUnseen ? unseen : movements;

  return (
    <section aria-label={listTitle(account)}>
      <h3 className="font-semibold text-heading">{listTitle(account)}</h3>
      <div className="mb-2 flex min-h-12 flex-wrap items-center justify-between gap-x-4">
        <p className="text-[15px] text-secondary-foreground">{listInstruction(account)}</p>
        {movements.length > 0 && (
          <Button variant="text" className="-mx-4" onClick={() => setOnlyUnseen(!onlyUnseen)}>
            {onlyUnseen ? "Ver todos" : "Ver los que no marqué"}
          </Button>
        )}
      </div>
      {shown.length === 0 && (
        <p className="py-3 text-[15px] text-secondary-foreground">
          {movements.length === 0
            ? "No hay movimientos en este mes."
            : "Marcaste todos: lo que falta no está registrado."}
        </p>
      )}
      <ul>
        {shown.map((movement) => {
          const { id, date, categoryId } = movement;
          const { title, place } = describeMovement(movement, names);
          const isSeen = seen.includes(id);
          return (
            <li key={id} className="border-b">
              <button
                type="button"
                aria-pressed={isSeen}
                onClick={() => onToggle(id)}
                className={cn(
                  "grid min-h-13 w-full grid-cols-[24px_52px_minmax(0,1fr)_auto] items-center gap-3 py-2 text-left text-[15px] transition-opacity active:opacity-55 sm:grid-cols-[28px_64px_minmax(0,1fr)_160px_minmax(112px,auto)] sm:gap-4",
                  isSeen && "text-muted-foreground",
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "flex size-[22px] items-center justify-center rounded-lg border-[1.5px] border-muted-foreground text-background",
                    isSeen && "border-primary bg-primary",
                  )}
                >
                  {isSeen && <Check className="size-4" strokeWidth={3} />}
                </span>
                <span className="text-secondary-foreground">{shortDate(date)}</span>
                <span className="leading-[1.3] wrap-anywhere">{title}</span>
                <span className="hidden truncate text-secondary-foreground sm:block">
                  {categoryId ? names.get(categoryId) : place}
                </span>
                <span className="justify-self-end">
                  <Amount type={movement.type} cents={movement.cents} />
                </span>
              </button>
              {onlyUnseen && (
                <div className="-ml-4 flex flex-wrap pb-1 sm:ml-7">
                  {onPending && (
                    <Button
                      variant="text"
                      aria-label={`Aún no aparece: ${title}`}
                      disabled={isDisabled}
                      onClick={() => onPending(movement, title)}
                    >
                      Aún no aparece
                    </Button>
                  )}
                  <Button asChild variant="text">
                    <Link
                      to={movementPath(id)}
                      state={{ movement } satisfies MovementLinkState}
                      aria-label={`Corregir ${title}`}
                    >
                      Corregir
                    </Link>
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
