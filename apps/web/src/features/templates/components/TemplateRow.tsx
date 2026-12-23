import type { Template } from "contract";
import { Ellipsis } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Amount } from "@/features/movements/components/Amount";
import { MovementIcon } from "@/features/movements/components/MovementIcon";
import { RowText } from "@/shared/components/RowText";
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
        className="flex min-h-18 min-w-0 flex-1 items-center gap-3.5 text-left transition-opacity active:opacity-55"
      >
        {/* A 320 px, con el botón de opciones, el nombre necesita ese lugar. */}
        <span className={onOptions && "max-[359px]:hidden"}>
          <MovementIcon type={type} />
        </span>
        {/* El punto no puede quedar solo al empezar un renglón. */}
        <RowText title={name} detail={details.filter(Boolean).join("\u00a0· ")} />
        <span className="flex shrink-0 flex-col items-end">
          {cents !== null && <Amount type={type} cents={cents} isPlanned />}
          {nextDate && (
            <span className="text-sm text-muted-foreground">{briefDate(nextDate, today)}</span>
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
