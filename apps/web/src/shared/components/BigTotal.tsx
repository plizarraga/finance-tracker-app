import { cn } from "@/shared/utils/cn";
import { formatMoney } from "@/shared/utils/money";

/** La cifra de una pantalla. Entre más larga, más chica: tiene que caber en un renglón a 320 px. */
export function BigTotal({ cents }: { cents: number }) {
  const text = formatMoney(cents);
  return (
    <p
      className={cn(
        "flex min-h-[53px] items-center font-semibold tracking-[-0.03em] whitespace-nowrap text-heading",
        text.length <= 12 && "text-[min(48px,13vw)]",
        text.length > 12 && text.length <= 15 && "text-[min(44px,10.4vw)]",
        text.length > 15 && "text-[min(34px,8vw)]",
        // Al final: `cn` descarta un interlineado que va antes del tamaño.
        "leading-[1.1]",
      )}
    >
      {text}
    </p>
  );
}
