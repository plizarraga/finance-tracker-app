import { ChevronLeft, ChevronRight, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

type Props = {
  unit: "Mes" | "Año";
  /** Sin él, por ese lado ya no hay nada. */
  onPrevious: (() => void) | undefined;
  onNext: (() => void) | undefined;
};

/** Para ir al periodo de junto sin salir de la pantalla. */
export function PeriodArrows({ unit, onPrevious, onNext }: Props) {
  return (
    <div className="flex shrink-0 gap-2">
      <Arrow label={`${unit} anterior`} icon={ChevronLeft} onMove={onPrevious} />
      <Arrow label={`${unit} siguiente`} icon={ChevronRight} onMove={onNext} />
    </div>
  );
}

type ArrowProps = { label: string; icon: LucideIcon; onMove: (() => void) | undefined };

/** No usa `disabled`: al llegar al último mes, el foco se perdería. */
const Arrow = ({ label, icon: Icon, onMove }: ArrowProps) => (
  <Button
    variant="icon"
    aria-label={label}
    aria-disabled={!onMove}
    onClick={onMove}
    className="bg-card aria-disabled:cursor-default aria-disabled:opacity-40 aria-disabled:active:opacity-40"
  >
    <Icon aria-hidden strokeWidth={1.8} />
  </Button>
);
