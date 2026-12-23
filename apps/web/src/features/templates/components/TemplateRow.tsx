import type { Template } from "contract";
import { Ellipsis } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Amount } from "@/features/movements/components/Amount";
import { RowText } from "@/shared/components/RowText";
import { cn } from "@/shared/utils/cn";

type Props = {
  template: Template;
  /** Los renglones de abajo: cuándo toca y su cuenta. */
  details: (string | undefined)[];
  /** Toca hoy o está atrasada: va resaltada. */
  isDue?: boolean;
  onUse: () => void;
  onOptions?: () => void;
};

/** Una plantilla: tocarla la registra. */
export function TemplateRow({ template, details, isDue = false, onUse, onOptions }: Props) {
  const { name, type, cents } = template;
  return (
    <li
      className={cn(
        "flex items-stretch",
        isDue ? "-mx-3 mb-1 rounded-2xl bg-primary-soft pl-3" : "border-b",
        isDue && !onOptions && "pr-3",
      )}
    >
      <button
        type="button"
        onClick={onUse}
        className={cn(
          "flex min-w-0 flex-1 items-center justify-between gap-4 text-left transition-opacity active:opacity-55",
          isDue ? "min-h-17" : "min-h-[61px]",
        )}
      >
        {/* El punto no puede quedar solo al empezar un renglón. */}
        <RowText title={name} detail={details.filter(Boolean).join("\u00a0· ")} />
        {cents !== null && <Amount type={type} cents={cents} isPlanned />}
      </button>
      {onOptions && (
        <Button
          variant="icon"
          className={cn("self-center", !isDue && "-mr-3")}
          aria-label={`Opciones de ${name}`}
          onClick={onOptions}
        >
          <Ellipsis aria-hidden className="size-6" strokeWidth={1.8} />
        </Button>
      )}
    </li>
  );
}
