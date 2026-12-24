import { isReconciled } from "contract";
import { Check } from "lucide-react";
import { accountLook } from "@/features/accounts/account-look";
import { IconCircle } from "@/shared/components/IconCircle";
import { cn } from "@/shared/utils/cn";
import type { ClosingRow } from "../../api/useClosing.ts";

type Props = {
  rows: ClosingRow[];
  today: string;
  currentId: string | undefined;
  onSelect: (accountId: string) => void;
};

/** Las cuentas del cierre, con palomita las que cuadran ahora. Se puede ir a cualquiera. */
export function AccountSteps({ rows, today, currentId, onSelect }: Props) {
  return (
    <ul className="divide-y">
      {rows.map((row) => {
        const isCurrent = row.accountId === currentId;
        return (
          <li key={row.accountId}>
            <button
              type="button"
              aria-current={isCurrent ? "step" : undefined}
              onClick={() => onSelect(row.accountId)}
              className={cn(
                "flex min-h-16 w-full items-center gap-3 py-2 text-left leading-[1.35] font-medium wrap-anywhere transition-opacity active:opacity-55",
                isCurrent && "font-semibold text-primary",
              )}
            >
              <IconCircle icon={accountLook(row.account).icon} />
              <span className="min-w-0 flex-1">
                {row.account.name}
                {isReconciled(row, today) && <span className="sr-only">, cuadra</span>}
              </span>
              {isReconciled(row, today) && (
                <Check aria-hidden className="size-5 shrink-0 text-primary" strokeWidth={1.8} />
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
