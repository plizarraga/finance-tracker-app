import { Check } from "lucide-react";
import { cn } from "@/shared/utils/cn";

/** La casilla de una fila que se marca. Solo se ve: quien dice si está marcada es el botón de la fila. */
export const TickBox = ({ isTicked }: { isTicked: boolean }) => (
  <span
    aria-hidden
    className={cn(
      "flex size-6 shrink-0 items-center justify-center rounded-lg border-[1.5px] border-muted-foreground text-card",
      isTicked && "border-primary bg-primary",
    )}
  >
    {isTicked && <Check className="size-4" strokeWidth={3} />}
  </span>
);
