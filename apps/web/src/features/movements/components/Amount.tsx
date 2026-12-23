import type { ReactNode } from "react";
import { type Movement, MOVEMENT_TYPE_LABELS, type MovementType } from "contract";
import { cn } from "@/shared/utils/cn";
import { formatMoney } from "@/shared/utils/money";

const ARROWS: Record<MovementType, { className: string; path: ReactNode } | undefined> = {
  expense: { className: "text-destructive", path: <path d="M12 5v14M6 13l6 6 6-6" /> },
  income: { className: "text-income", path: <path d="M12 19V5M6 11l6-6 6 6" /> },
  transfer: { className: "text-muted-foreground", path: <path d="M4 9h15l-4-4M20 15H5l4 4" /> },
  adjustment: undefined,
};

/** El monto de un movimiento. La flecha dice hacia dónde fue; solo el ajuste lleva signo. */
export function Amount({ type, cents }: Pick<Movement, "type" | "cents">) {
  const arrow = ARROWS[type];
  const plus = type === "adjustment" && cents > 0 ? "+" : "";
  return (
    <span
      className={cn(
        "flex shrink-0 items-center gap-1.5 font-medium whitespace-nowrap",
        type === "income" && "text-income",
      )}
    >
      <span className="sr-only">{MOVEMENT_TYPE_LABELS[type]}, </span>
      {arrow && (
        <svg
          aria-hidden
          viewBox="0 0 24 24"
          className={cn("size-4 shrink-0", arrow.className)}
          fill="none"
          stroke="currentColor"
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {arrow.path}
        </svg>
      )}
      {plus + formatMoney(cents)}
    </span>
  );
}
