import type { Account, Movement } from "contract";
import { Check } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Amount } from "@/features/movements/components/Amount";
import { movementPath, type MovementLinkState } from "@/features/movements/movement-paths";
import { describeMovement, type Names } from "@/features/movements/utils/describe-movement";
import { Card } from "@/shared/components/Card";
import { RowText } from "@/shared/components/RowText";
import { Section } from "@/shared/components/Section";
import { cn } from "@/shared/utils/cn";
import { briefDate } from "@/shared/utils/dates";
import { listInstruction, listTitle } from "../../utils/account-texts.ts";

type Props = {
  account: Account;
  movements: Movement[];
  names: Names;
  today: string;
  seen: string[];
  onToggle: (id: string) => void;
  /** Apartar uno que el banco no muestra. Sin esto, la cuenta no tiene banco que lo muestre. */
  onPending: ((movement: Movement, title: string) => void) | undefined;
  isDisabled: boolean;
};

/** Marcar solo ayuda a buscar: lo que queda sin marcar es lo que no está en el banco. */
export function MovementsToTick(props: Props) {
  const { account, movements, names, today, seen, onToggle, onPending, isDisabled } = props;
  const [onlyUnseen, setOnlyUnseen] = useState(false);
  const unseen = movements.filter(({ id }) => !seen.includes(id));
  const shown = onlyUnseen ? unseen : movements;

  return (
    <Section title={listTitle(account)}>
      <div className="-mt-1 mb-1 flex min-h-12 flex-wrap items-center justify-between gap-x-4 px-2">
        <p className="text-[15px] text-secondary-foreground">{listInstruction(account)}</p>
        {movements.length > 0 && (
          <Button variant="text" className="-mx-4" onClick={() => setOnlyUnseen(!onlyUnseen)}>
            {onlyUnseen ? "Ver todos" : "Ver los que no marqué"}
          </Button>
        )}
      </div>
      {shown.length === 0 && (
        <p className="px-2 py-3 text-[15px] text-secondary-foreground">
          {movements.length === 0
            ? "No hay movimientos en este mes."
            : "Marcaste todos: lo que falta no está registrado."}
        </p>
      )}
      <Card as="ul">
        {shown.map((movement) => {
          const { id, type, cents, date, name, categoryId, toAccountId } = movement;
          const { title, detail } = describeMovement(movement, names);
          // La cuenta ya está en el título de la lista: solo una transferencia tiene otra que decir.
          const category = name && categoryId ? names.get(categoryId) : undefined;
          const isSeen = seen.includes(id);
          return (
            <li key={id}>
              <button
                type="button"
                aria-pressed={isSeen}
                onClick={() => onToggle(id)}
                className={cn(
                  "flex min-h-18 w-full items-center gap-4 text-left transition-opacity active:opacity-55",
                  isSeen && "text-muted-foreground",
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "flex size-6 shrink-0 items-center justify-center rounded-[7px] border-[1.5px] border-muted-foreground text-card",
                    isSeen && "border-primary bg-primary",
                  )}
                >
                  {isSeen && <Check className="size-4" strokeWidth={3} />}
                </span>
                <RowText title={title} detail={toAccountId ? detail : category} />{" "}
                <span className="flex shrink-0 flex-col items-end">
                  <Amount type={type} cents={cents} />{" "}
                  <span className="text-sm text-muted-foreground">{briefDate(date, today)}</span>
                </span>
              </button>
              {onlyUnseen && (
                <div className="ml-7 flex flex-wrap pb-1">
                  {onPending && (
                    <Button
                      variant="text"
                      className="px-3"
                      aria-label={`Aún no aparece: ${title}`}
                      disabled={isDisabled}
                      onClick={() => onPending(movement, title)}
                    >
                      Aún no aparece
                    </Button>
                  )}
                  <Button asChild variant="text" className="px-3">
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
      </Card>
    </Section>
  );
}
