import { Check } from "lucide-react";
import { cn } from "@/shared/utils/cn";
import type { ClosingRow } from "../../api/useClosing.ts";
import { isReconciled } from "../../utils/progress.ts";

type Props = {
  rows: ClosingRow[];
  currentId: string | undefined;
  onSelect: (accountId: string) => void;
};

/** Las cuentas del cierre, con palomita las que cuadran ahora. Se puede ir a cualquiera. */
export function AccountSteps({ rows, currentId, onSelect }: Props) {
  return (
    <ul>
      {rows.map((row) => {
        const isCurrent = row.accountId === currentId;
        return (
          <li key={row.accountId}>
            <button
              type="button"
              aria-current={isCurrent ? "step" : undefined}
              onClick={() => onSelect(row.accountId)}
              className={cn(
                "flex min-h-13 w-full items-center justify-between gap-3 py-2 text-left leading-[1.35] wrap-anywhere text-secondary-foreground transition-opacity active:opacity-55",
                isCurrent && "font-semibold text-heading",
              )}
            >
              <span>
                {row.account.name}
                {isReconciled(row) && <span className="sr-only">, cuadra</span>}
              </span>
              {isReconciled(row) && (
                <Check aria-hidden className="size-5 shrink-0 text-primary" strokeWidth={2} />
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
