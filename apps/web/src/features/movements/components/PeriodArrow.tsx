import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/shared/utils/cn";

type Props = {
  unit: "Mes" | "Año";
  to: "anterior" | "siguiente";
  /** Sin él, por ese lado ya no hay nada. */
  onMove: (() => void) | undefined;
  /** El fondo del círculo, que cambia dentro de una card. */
  className: string;
};

/** Al periodo de junto. No usa `disabled`: al llegar al último, el foco se perdería. */
export function PeriodArrow({ unit, to, onMove, className }: Props) {
  const Icon = to === "anterior" ? ChevronLeft : ChevronRight;
  return (
    <Button
      type="button"
      variant="icon"
      aria-label={`${unit} ${to}`}
      aria-disabled={!onMove}
      onClick={onMove}
      className={cn(
        "aria-disabled:cursor-default aria-disabled:opacity-40 aria-disabled:active:opacity-40",
        className,
      )}
    >
      <Icon aria-hidden strokeWidth={1.8} />
    </Button>
  );
}
