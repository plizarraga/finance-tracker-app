import { cn } from "@/shared/utils/cn";
import { monthName } from "@/shared/utils/dates";
import { type Search, yearOf } from "../search-state.ts";

type Props = { search: Search; onChange: (view: Search["view"]) => void; className?: string };

/** `[Diciembre | 2026]`: el mes elegido o su año completo. */
export function PeriodSwitch({ search, onChange, className = "mt-5" }: Props) {
  const options = [
    { view: "month", label: monthName(search.month) },
    { view: "year", label: yearOf(search) },
  ] as const;
  return (
    <fieldset
      aria-label="Periodo"
      className={cn("grid grid-cols-2 gap-1 rounded-full bg-segment p-1", className)}
    >
      {options.map(({ view, label }) => (
        <button
          key={view}
          type="button"
          aria-pressed={search.view === view}
          onClick={() => onChange(view)}
          className="h-12 rounded-full font-medium text-secondary-foreground transition-opacity active:opacity-55 aria-pressed:bg-card aria-pressed:text-primary"
        >
          {label}
        </button>
      ))}
    </fieldset>
  );
}
