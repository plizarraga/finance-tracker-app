import { ChevronDown } from "lucide-react";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/shared/utils/cn";

type Props = {
  /** Qué es, para el lector de pantalla, cuando el texto solo no lo dice. */
  label?: string;
  children: string;
  /** Es lo que falta para guardar. */
  isMissing?: boolean;
  /** Por qué no se aceptó. Ocupa su propio renglón, debajo. */
  error?: string | undefined;
  onClick: () => void;
};

/** Un dato ya puesto que se puede cambiar. */
export function Pill({ label, children, isMissing = false, error, onClick }: Props) {
  const errorId = useId();
  return (
    <>
      <Button
        onClick={onClick}
        aria-describedby={error ? errorId : undefined}
        className={cn(
          "max-w-full gap-1.5 pr-3",
          isMissing && "border-primary",
          error && "border-destructive",
        )}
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
      {error && (
        <p
          id={errorId}
          role="alert"
          className="basis-full text-center text-sm text-pretty text-destructive"
        >
          {error}
        </p>
      )}
    </>
  );
}
