import { ChevronRight, type LucideIcon } from "lucide-react";
import { IconCircle } from "./IconCircle.tsx";
import { RowText } from "./RowText.tsx";

type Props = {
  label: string;
  detail?: string;
  /** Lo que borra o archiva: va al final, en rojo y con su icono. */
  destructiveIcon?: LucideIcon;
  onClick: () => void;
};

/** Algo que se puede hacer desde una hoja. */
export function SheetAction({ label, detail, destructiveIcon, onClick }: Props) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-16 w-full items-center gap-3.5 border-b text-left transition-opacity last:border-b-0 active:opacity-55"
    >
      {destructiveIcon && <IconCircle icon={destructiveIcon} tone="destructive" />}
      <RowText title={label} detail={detail} isDestructive={Boolean(destructiveIcon)} />
      {!destructiveIcon && (
        <ChevronRight
          aria-hidden
          className="size-[18px] shrink-0 text-muted-foreground"
          strokeWidth={1.8}
        />
      )}
    </button>
  );
}
