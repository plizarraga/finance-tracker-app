import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/shared/utils/cn";

type Props = {
  /** Qué es, para el lector de pantalla, cuando el texto solo no lo dice. */
  label?: string;
  children: string;
  /** Es lo que falta para guardar. */
  isMissing?: boolean;
  onClick: () => void;
};

/** Un dato ya puesto que se puede cambiar. */
export function Pill({ label, children, isMissing = false, onClick }: Props) {
  return (
    <Button
      onClick={onClick}
      className={cn("max-w-full gap-1.5 pr-3", isMissing && "border-primary")}
    >
      <span className="truncate">
        {label && <span className="sr-only">{label}: </span>}
        {children}
      </span>
      <ChevronDown
        aria-hidden
        className="size-4 shrink-0 text-muted-foreground"
        strokeWidth={1.8}
      />
    </Button>
  );
}
