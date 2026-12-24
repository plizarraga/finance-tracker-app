import { monthLabel } from "contract";
import { type ComponentProps, useState } from "react";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/shared/utils/cn";
import { monthName } from "@/shared/utils/dates";
import { focusOnOpen } from "@/shared/utils/focus-on-open";
import { monthsIn, yearOf, yearsBeside } from "../utils/history.ts";
import { PeriodArrow } from "./PeriodArrow.tsx";

type Props = {
  today: string;
  /** El que se está viendo; con `isYear`, su año completo. */
  month: string;
  isYear: boolean;
  onMonth: (month: string) => void;
  onYear: ((year: number) => void) | undefined;
  onClose: () => void;
};

/** Los meses de un año, y las flechas para llegar a otro. Los que todavía no llegan no se pueden elegir. */
export function PeriodSheet({ today, month, isYear, onMonth, onYear, onClose }: Props) {
  const [year, setYear] = useState(() => yearOf(month));
  const { previous, next } = yearsBeside(year, today);
  const moveTo = (to: number | undefined) => (to === undefined ? undefined : () => setYear(to));
  const isShown = isYear && year === yearOf(month);

  return (
    <Sheet title={onYear ? "Elige un mes o un año" : "Elige un mes"} onClose={onClose}>
      <div className="flex items-center justify-between pt-2">
        <PeriodArrow unit="Año" to="anterior" onMove={moveTo(previous)} className="bg-icon" />
        <p aria-live="polite" className="text-lg font-semibold text-heading">
          {year}
        </p>
        <PeriodArrow unit="Año" to="siguiente" onMove={moveTo(next)} className="bg-icon" />
      </div>
      {onYear && (
        <Choice isSelected={isShown} onClick={() => onYear(year)} className="mt-4 w-full bg-icon">
          Todo {year}
        </Choice>
      )}
      <div className="mt-3 grid grid-cols-3 gap-1">
        {monthsIn(year, today).map(({ month: option, isFuture }) => (
          <Choice
            key={option}
            aria-label={monthLabel(option)}
            isSelected={!isYear && option === month}
            disabled={isFuture}
            onClick={() => onMonth(option)}
          >
            {monthName(option)}
          </Choice>
        ))}
      </div>
    </Sheet>
  );
}

type ChoiceProps = ComponentProps<"button"> & { isSelected: boolean };

/** Al abrir, el foco está en lo que se está viendo. */
const Choice = ({ isSelected, className, ...props }: ChoiceProps) => (
  <button
    ref={isSelected ? focusOnOpen : undefined}
    type="button"
    aria-pressed={isSelected}
    className={cn(
      // «Septiembre» elegido cabe con aire en su óvalo a 320 px.
      "h-13 rounded-full text-[min(15px,4.2vw)] font-medium transition-opacity active:opacity-55 disabled:opacity-40",
      className,
      isSelected && "bg-primary-soft font-semibold text-primary",
    )}
    {...props}
  />
);
