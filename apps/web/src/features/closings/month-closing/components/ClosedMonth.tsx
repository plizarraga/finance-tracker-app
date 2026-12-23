import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { monthName } from "@/shared/utils/dates";
import { RetryLine } from "./RetryLine.tsx";
import type { ClosingView } from "../../api/useClosing.ts";
import { closedSummary } from "../../utils/progress.ts";

type Retryable = { isFetching: boolean; refetch: () => Promise<unknown> };
type Props = {
  view: ClosingView;
  onDone: () => void;
  /** Solo el último mes cerrado se puede reabrir. */
  onReopen: (() => void) | undefined;
  /** No se supo cuál es el último cerrado. */
  failedList: Retryable | undefined;
};

export function ClosedMonth({ view, onDone, onReopen, failedList }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  const { month, rows } = view;
  const name = monthName(month);

  // El botón de cerrar ya no está: el foco se queda en lo que pasó.
  useEffect(() => heading.current?.focus(), []);

  return (
    <div className="flex flex-1 flex-col items-center justify-center px-6 py-12 text-center">
      <h2
        ref={heading}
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
      {failedList && (
        <RetryLine
          className="mt-6"
          message="No se pudo saber si se puede reabrir."
          isRetrying={failedList.isFetching}
          onRetry={() => void failedList.refetch()}
        />
      )}
      {onReopen && (
        <Button variant="text" className="mt-3" onClick={onReopen}>
          Reabrir {name.toLowerCase()}
        </Button>
      )}
    </div>
  );
}
