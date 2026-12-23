import { Check } from "lucide-react";
import type { ReactNode } from "react";

type Props = {
  /** `undefined` es una acción, no una respuesta. */
  isSelected?: boolean | undefined;
  onClick: () => void;
  children: ReactNode;
};

/** Una respuesta o una acción dentro de una hoja. */
export function SheetOption({ isSelected, onClick, children }: Props) {
  return (
    <button
      type="button"
      aria-pressed={isSelected}
      onClick={onClick}
      className="flex min-h-14 w-full items-center justify-between gap-4 py-2 text-left leading-[1.35] font-medium wrap-anywhere transition-opacity active:opacity-55"
    >
      {children}
      {isSelected && (
        <Check aria-hidden className="size-6 shrink-0 text-primary" strokeWidth={1.8} />
      )}
    </button>
  );
}
