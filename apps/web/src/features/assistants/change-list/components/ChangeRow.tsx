import { useMutation } from "@tanstack/react-query";
import { type AssistantMovementChange, localDate, MOVEMENT_TYPE_LABELS } from "contract";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/core/http/client";
import { Amount } from "@/features/movements/components/Amount";
import { MovementIcon } from "@/features/movements/components/MovementIcon";
import { describeMovement, type Names } from "@/features/movements/utils/describe-movement";
import { ConfirmSheet } from "@/shared/components/ConfirmSheet";
import { RowText } from "@/shared/components/RowText";
import type { Sheets } from "@/shared/hooks/useSheet";
import { cn } from "@/shared/utils/cn";
import { briefDate } from "@/shared/utils/dates";
import { formatMoney } from "@/shared/utils/money";
import { useAssistantActions } from "../../api/useAssistantActions.ts";
import { describeChange } from "../../utils/describe-change.ts";

type Props = { change: AssistantMovementChange; names: Names; today: string; sheets: Sheets };

const clock = new Intl.DateTimeFormat("es-MX", { hour: "numeric", minute: "2-digit" });

/** Un alta o una corrección, con su «Deshacer». Lo escrito por un asistente se pinta como texto: nunca enlaza. */
export function ChangeRow({ change, names, today, sheets }: Props) {
  const { id, assistantName, action, before, after, createdAt, undoneAt } = change;
  const actions = useAssistantActions();
  const undo = useMutation({ mutationFn: () => actions.undo(change) });
  const { title, detail } = describeMovement(after, names);
  const type = MOVEMENT_TYPE_LABELS[after.type].toLowerCase();
  const verb = action === "create" ? "registró" : "corrigió";
  const label = undo.isPending ? "Deshaciendo…" : "Deshacer";
  const isOtherDay = after.date !== localDate(new Date(createdAt));

  return (
    <li className="pt-1 pb-2">
      <div className="flex min-h-18 items-center gap-3.5">
        <MovementIcon type={after.type} />
        <RowText title={title} detail={detail} />
        <span className="flex shrink-0 flex-col items-end">
          <Amount type={after.type} cents={after.cents} />
          {isOtherDay && (
            <span className="text-sm text-muted-foreground">{briefDate(after.date, today)}</span>
          )}
        </span>
      </div>
      {before && (
        <ul className="mb-1 rounded-xl bg-background px-3 py-2 text-sm text-secondary-foreground">
          {describeChange(before, after, names, today).map((line) => (
            <li key={line} className="wrap-anywhere">
              {line}
            </li>
          ))}
        </ul>
      )}
      <div className="flex min-h-12 items-center justify-between gap-3">
        <p className="min-w-0 text-sm text-muted-foreground wrap-anywhere">
          {assistantName} {verb} · {clock.format(createdAt)}
        </p>
        {undoneAt === null ? (
          <Button
            variant="text"
            className={cn("-mr-4", !before && "text-destructive")}
            aria-label={`${label} ${title}`}
            aria-haspopup={before ? undefined : "dialog"}
            disabled={undo.isPending}
            onClick={() => (before ? undo.mutate() : sheets.open(id))}
          >
            {label}
          </Button>
        ) : (
          <span className="shrink-0 text-sm font-medium text-muted-foreground">Deshecho</span>
        )}
      </div>
      {undo.error && (
        <p role="alert" className="pb-2 text-sm text-destructive">
          {errorMessage(undo.error)}
        </p>
      )}
      {sheets.sheet === id && (
        <ConfirmSheet
          title={`¿Deshacer «${title}»?`}
          consequence={`Se borra el ${type} de ${formatMoney(after.cents)} que registró ${assistantName}.`}
          action={`Borrar ${type}`}
          onConfirm={() => sheets.closeThen(() => undo.mutate())}
          onClose={sheets.close}
        />
      )}
    </li>
  );
}
