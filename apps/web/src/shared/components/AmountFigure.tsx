import { cn } from "@/shared/utils/cn";
import { keypadLabel } from "@/shared/utils/keypad";

/** El monto que se va tecleando. Entre más largo, más chico: cabe en un renglón a 320 px. */
export function AmountFigure({ text }: { text: string }) {
  const label = keypadLabel(text);
  return (
    <output
      aria-label="Monto"
      className={cn(
        "font-semibold tracking-[-0.03em] whitespace-nowrap",
        text ? "text-heading" : "text-muted-foreground",
        label.length <= 7 && "text-[64px]",
        label.length > 7 && label.length <= 10 && "text-[min(52px,14vw)]",
        label.length > 10 && "text-[min(44px,11.5vw)]",
        // Al final: `cn` descarta un interlineado que va antes del tamaño.
        "leading-[1.05]",
      )}
    >
      {label}
    </output>
  );
}
