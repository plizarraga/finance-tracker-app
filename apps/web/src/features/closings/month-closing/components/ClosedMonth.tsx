import { Button } from "@/components/ui/button";
import { monthName } from "@/shared/utils/dates";
import type { ClosingView } from "../../api/useClosing.ts";
import { closedSummary } from "../../utils/progress.ts";

type Props = {
  view: ClosingView;
  onDone: () => void;
  /** Solo el último mes cerrado se puede reabrir. */
  onReopen: (() => void) | undefined;
};

export function ClosedMonth({ view, onDone, onReopen }: Props) {
  const { month, rows } = view;
  const name = monthName(month);
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-6 py-12 text-center">
      <h2
        // El botón de cerrar ya no está: el foco se queda en lo que pasó.
        ref={(heading) => heading?.focus()}
        tabIndex={-1}
        className="text-[min(48px,11vw)] leading-[1.1] font-semibold tracking-[-0.03em] text-heading outline-none"
      >
        {name} quedó cerrado
      </h2>
      <p className="mt-3 text-pretty text-secondary-foreground">
        {closedSummary(rows.map(({ account }) => account.kind))}
      </p>
      <Button variant="primary" className="mt-9 max-w-60" onClick={onDone}>
        Listo
      </Button>
      {onReopen && (
        <Button variant="text" className="mt-3" onClick={onReopen}>
          Reabrir {name.toLowerCase()}
        </Button>
      )}
    </div>
  );
}
