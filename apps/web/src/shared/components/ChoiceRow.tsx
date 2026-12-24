import { ChevronDown } from "lucide-react";
import type { ControllerRenderProps } from "react-hook-form";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/shared/utils/cn";
import { FieldRow } from "./FieldRow.tsx";

export type Choice = {
  label: string;
  /** Vacío, todavía no hay nada puesto. */
  value: string;
  /** Lo que se ve mientras está vacío. */
  placeholder?: string | undefined;
  /** Viene en camino: no se dice que está vacío ni qué es. */
  isLoading?: boolean | undefined;
  /** Es lo que falta para guardar. */
  isMissing?: boolean | undefined;
  /** Por qué no se aceptó. */
  error?: string | undefined;
  onClick: () => void;
};

type Props = Choice & {
  /** Lo que da `Controller`, si el dato es de un formulario que lo valida. */
  field?: Pick<ControllerRenderProps, "name" | "ref" | "onBlur">;
};

/** Un dato que se elige en una hoja, en una fila: se ve lo elegido y tocarlo la abre. */
export function ChoiceRow(props: Props) {
  const { label, value, placeholder = "Elegir", isLoading, isMissing, error, onClick } = props;
  return (
    <FieldRow label={label} error={error} field={props.field ?? {}}>
      {({ className, ...input }) => (
        <button
          {...input}
          type="button"
          aria-haspopup="dialog"
          aria-label={isLoading ? label : `${label}: ${value || placeholder}`}
          onClick={onClick}
          className={cn(
            className,
            "flex items-center justify-end gap-1.5 transition-opacity active:opacity-55",
            !value && (isMissing ? "text-primary" : "text-muted-foreground"),
          )}
        >
          {isLoading ? (
            <>
              <Skeleton className="h-3 w-16" />
              <span role="status" className="sr-only">
                Cargando…
              </span>
            </>
          ) : (
            <span className="truncate">{value || placeholder}</span>
          )}
          <ChevronDown
            aria-hidden
            className="size-[18px] shrink-0 text-muted-foreground"
            strokeWidth={1.8}
          />
        </button>
      )}
    </FieldRow>
  );
}
