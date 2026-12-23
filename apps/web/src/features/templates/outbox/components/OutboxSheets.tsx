import { MOVEMENT_TYPE_LABELS } from "contract";
import { Trash2 } from "lucide-react";
import { useNavigate } from "react-router";
import { Sheet } from "@/components/ui/sheet";
import { useNames } from "@/features/movements/api/useNames";
import { Amount } from "@/features/movements/components/Amount";
import { MovementIcon } from "@/features/movements/components/MovementIcon";
import { describeMovement, type Names } from "@/features/movements/utils/describe-movement";
import { ConfirmSheet } from "@/shared/components/ConfirmSheet";
import { RowText } from "@/shared/components/RowText";
import { SheetAction } from "@/shared/components/SheetAction";
import type { Sheets } from "@/shared/hooks/useSheet";
import { useToday } from "@/shared/hooks/useToday";
import { briefDate } from "@/shared/utils/dates";
import { formatMoney } from "@/shared/utils/money";
import { BLANK_CAPTURE_PATH, type BlankCaptureState } from "../../template-paths.ts";
import { type QueuedMovement, statusOf } from "../outbox-storage.ts";
import { useOutbox } from "../useOutbox.ts";

const LIST = "outbox";
const itemSheet = (id: string) => `${LIST}:${id}`;
const removeSheet = (id: string) => `${LIST}-remove:${id}`;

export const isOutboxSheet = (sheet: string | undefined) => sheet?.startsWith(LIST) ?? false;

type Props = { sheets: Sheets; queue: QueuedMovement[] };

/** Lo que está por enviarse. De ahí se abre cada uno, para corregirlo o quitarlo. */
export function OutboxSheets({ sheets, queue }: Props) {
  const { names = new Map<string, string>() } = useNames();
  const { outbox } = useOutbox();
  const today = useToday();
  const { sheet, open, close, closeThen } = sheets;
  const opened = queue.find(({ id }) => sheet === itemSheet(id));
  const asked = queue.find(({ id }) => sheet === removeSheet(id));

  if (opened) {
    return (
      <ItemSheet
        queued={opened}
        names={names}
        today={today}
        onRemove={() => open(removeSheet(opened.id), { replace: true })}
        onForget={() => closeThen(() => outbox.discard(opened.id))}
        onClose={close}
      />
    );
  }
  if (asked) {
    const { type, cents, date } = asked.content;
    return (
      <ConfirmSheet
        title={`¿Quitar «${describe(asked, names).title}»?`}
        consequence={`${formatMoney(cents)}, ${briefDate(date, today).toLowerCase()}. Ya no se va a registrar.`}
        action={`Quitar ${MOVEMENT_TYPE_LABELS[type].toLowerCase()}`}
        onConfirm={() => closeThen(() => outbox.discard(asked.id))}
        onClose={close}
      />
    );
  }
  // También si el que estaba abierto ya se envió.
  return (
    <Sheet
      title="Por enviar"
      subtitle={queue.length > 0 ? "Están en este teléfono, todavía no en tus cuentas." : undefined}
      onClose={close}
    >
      {queue.length === 0 && (
        <p role="status" className="py-4 text-secondary-foreground">
          Ya se envió todo.
        </p>
      )}
      <ul>
        {queue.map((queued) => (
          <li key={queued.id} className="border-b last:border-b-0">
            <ItemButton
              queued={queued}
              names={names}
              today={today}
              onClick={() => open(itemSheet(queued.id), { replace: true })}
            />
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

/** Cómo se lee uno que todavía no está en la cuenta. */
const describe = ({ content }: QueuedMovement, names: Names) =>
  describeMovement({ toAccountId: null, categoryId: null, ...content }, names);

/** Qué pasó con uno que ya no se manda solo. El motivo va después. */
const PROBLEMS = {
  waiting: "",
  undoing: "",
  rejected: "No se pudo enviar. ",
  notUndone: "No se pudo borrar y sigue en Movimientos. ",
};

type ItemProps = { queued: QueuedMovement; names: Names; today: string };

function ItemButton({ queued, names, today, onClick }: ItemProps & { onClick: () => void }) {
  const { content, rejection } = queued;
  const { type, cents, date } = content;
  const { title, detail } = describe(queued, names);
  // En la fila caben dos renglones: va el motivo, y al abrirlo se dice completo.
  const problem =
    rejection &&
    `${statusOf(queued) === "notUndone" ? "No se pudo borrar. " : ""}${rejection.message}`;
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-18 w-full items-center gap-3.5 text-left transition-opacity active:opacity-55"
    >
      <MovementIcon type={type} />
      <RowText
        title={title}
        detail={problem ? <span className="text-destructive">{problem}</span> : detail}
      />
      <span className="flex shrink-0 flex-col items-end">
        <Amount type={type} cents={cents} />
        <span className="text-sm text-muted-foreground">{briefDate(date, today)}</span>
      </span>
    </button>
  );
}

type ItemSheetProps = ItemProps & {
  onRemove: () => void;
  onForget: () => void;
  onClose: () => void;
};

function ItemSheet({ queued, names, today, onRemove, onForget, onClose }: ItemSheetProps) {
  const navigate = useNavigate();
  const { id, content, rejection } = queued;
  const status = statusOf(queued);
  const { title, detail } = describe(queued, names);
  const correct = () =>
    void navigate(BLANK_CAPTURE_PATH, {
      replace: true,
      state: { correct: id } satisfies BlankCaptureState,
    });
  return (
    <Sheet
      title={title}
      subtitle={[formatMoney(content.cents), briefDate(content.date, today), detail]
        .filter(Boolean)
        .join("\u00a0· ")}
      onClose={onClose}
    >
      {rejection && (
        <p className="pt-2 pb-3 text-destructive">{PROBLEMS[status] + rejection.message}</p>
      )}
      {status === "notUndone" ? (
        // El movimiento sigue en la cuenta: aquí no se pierde nada.
        <SheetAction label="Entendido, quitar de esta lista" onClick={onForget} />
      ) : (
        <>
          {status === "rejected" && <SheetAction label="Corregir" onClick={correct} />}
          <SheetAction label="Quitar" destructiveIcon={Trash2} onClick={onRemove} />
        </>
      )}
    </Sheet>
  );
}
