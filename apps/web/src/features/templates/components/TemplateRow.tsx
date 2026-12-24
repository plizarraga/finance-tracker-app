import { MOVEMENT_TYPE_LABELS, type Template } from "contract";
import { Ellipsis, Pin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Amount } from "@/features/movements/components/Amount";
import { MovementIcon } from "@/features/movements/components/MovementIcon";
import { RowText } from "@/shared/components/RowText";
import { cn } from "@/shared/utils/cn";
import { briefDate } from "@/shared/utils/dates";

type Props = {
  template: Template;
  /** El renglón de abajo: su cuenta y, en Plantillas, cada cuándo. */
  details: (string | undefined)[];
  today: string;
  onUse: () => void;
  onOptions?: () => void;
};

/** Una plantilla: tocarla la registra. */
export function TemplateRow({ template, details, today, onUse, onOptions }: Props) {
  const { name, type, cents, nextDate } = template;
  return (
    <li className="flex items-center gap-1">
      <button
        type="button"
        onClick={onUse}
        className="flex min-h-18 min-w-0 flex-1 items-center gap-3.5 text-left transition-opacity max-[359px]:gap-2 active:opacity-55"
      >
        {/* A 320 px, con monto y botón de opciones, el nombre necesita ese lugar y el signo ya dice el tipo. */}
        <span className={cn(onOptions && cents !== null && "max-[359px]:hidden")}>
          <MovementIcon type={type} />
        </span>
        {/* El punto no puede quedar solo al empezar un renglón. */}
        <RowText
          title={name}
          mark={template.pinned && <PinnedMark />}
          detail={details.filter(Boolean).join("\u00a0· ")}
        />
        <span className="flex shrink-0 flex-col items-end">
          {cents === null ? (
            <span className="sr-only">{MOVEMENT_TYPE_LABELS[type]}</span>
          ) : (
            <Amount type={type} cents={cents} isPlanned />
          )}
          {nextDate && (
            <span
              className={cn(
                "text-right text-sm text-muted-foreground",
                // Con el icono a la vista, la fecha con año usa dos renglones.
                cents === null && "max-[359px]:max-w-13",
              )}
            >
              {briefDate(nextDate, today)}
            </span>
          )}
        </span>
      </button>
      {onOptions && (
        <Button
          variant="icon"
          className="-mr-3"
          aria-label={`Opciones de ${name}`}
          onClick={onOptions}
        >
          <Ellipsis aria-hidden className="size-6" strokeWidth={1.8} />
        </Button>
      )}
    </li>
  );
}

/** Por qué esta va antes que las demás. Tan alta como el primer renglón del nombre, para ir centrada en él. */
const PinnedMark = () => (
  <span className="flex h-[1.35em] shrink-0 items-center text-muted-foreground">
    <Pin aria-hidden className="size-3.5" strokeWidth={2} />
    <span className="sr-only">Fijada</span>
  </span>
);
