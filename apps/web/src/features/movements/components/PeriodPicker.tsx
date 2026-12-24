import { monthLabel } from "contract";
import { ChevronDown } from "lucide-react";
import { useSheet } from "@/shared/hooks/useSheet";
import { monthsBeside, yearOf, yearsBeside } from "../utils/history.ts";
import { PeriodArrow } from "./PeriodArrow.tsx";
import { PeriodSheet } from "./PeriodSheet.tsx";

const SHEET = "period";

type Props = {
  today: string;
  /** `YYYY-MM`. Viendo un año completo dice cuál es. */
  month: string;
  onMonth: (month: string) => void;
  /** Con él también se puede ver un año completo. */
  onYear?: (year: number) => void;
  isYear?: boolean;
  /** El periodo es el título de la pantalla. */
  isTitle?: boolean;
};

/**
 * `‹  Diciembre de 2026 ⌄  ›`: las flechas van al periodo de junto y el nombre abre todos. Su ancho no depende del
 * nombre: las flechas no se mueven bajo el dedo.
 */
export function PeriodPicker(props: Props) {
  const { today, month, onMonth, onYear, isYear = false, isTitle = false } = props;
  const { sheet, open, close, closeThen } = useSheet();
  const Name = isTitle ? "h1" : "div";
  const beside = isYear ? yearsBeside(yearOf(month), today) : monthsBeside(month, today);
  const goTo = (to: string | number | undefined) => {
    if (to === undefined) return undefined;
    return () => (typeof to === "number" ? onYear?.(to) : onMonth(to));
  };
  const arrow = { unit: isYear ? "Año" : "Mes", className: "bg-card" } as const;

  return (
    <>
      <fieldset aria-label="Periodo" className="flex w-full items-center lg:w-[336px]">
        <PeriodArrow {...arrow} to="anterior" onMove={goTo(beside.previous)} />
        {/* Con las flechas el foco no se mueve: el periodo nuevo se tiene que anunciar. */}
        <Name aria-live="polite" className="min-w-0 flex-1">
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => open(SHEET)}
            // El nombre más largo, «Septiembre de 2026», cabe en un renglón a 320 px.
            className="flex h-12 w-full items-center justify-center gap-1 rounded-full text-[min(20px,5.3vw)] leading-tight font-semibold tracking-[-0.3px] whitespace-nowrap text-heading transition-opacity active:opacity-55"
          >
            {isYear ? yearOf(month) : monthLabel(month)}
            <ChevronDown
              aria-hidden
              className="size-[18px] shrink-0 text-muted-foreground"
              strokeWidth={1.8}
            />
          </button>
        </Name>
        <PeriodArrow {...arrow} to="siguiente" onMove={goTo(beside.next)} />
      </fieldset>
      {sheet === SHEET && (
        <PeriodSheet
          today={today}
          month={month}
          isYear={isYear}
          onMonth={(chosen) => closeThen(() => onMonth(chosen))}
          onYear={onYear && ((year) => closeThen(() => onYear(year)))}
          onClose={close}
        />
      )}
    </>
  );
}
