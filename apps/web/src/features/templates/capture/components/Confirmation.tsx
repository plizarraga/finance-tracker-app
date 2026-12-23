import { useMutation } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/core/http/client";
import { FormError } from "@/shared/components/FormError";
import { formatMoney } from "@/shared/utils/money";

/** «Deshacer» queda donde estaba «Guardar»: el segundo toque de un doble toque no debe caerle. */
const IGNORE_TAPS_MS = 600;

type Props = {
  cents: number;
  /** «Despensa, Banorte». */
  summary: string;
  onDone: () => void;
  onUndo: () => Promise<unknown>;
  /** Solo en lo que no salió de una plantilla. */
  onSaveTemplate?: () => void;
};

export function Confirmation({ cents, summary, onDone, onUndo, onSaveTemplate }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [isResting, setIsResting] = useState(true);
  const undo = useMutation({ mutationFn: onUndo });

  // El foco estaba en «Guardar», que ya no existe. Así el lector de pantalla además lo cuenta.
  useEffect(() => {
    heading.current?.focus();
    const timer = setTimeout(() => setIsResting(false), IGNORE_TAPS_MS);
    return () => clearTimeout(timer);
  }, []);

  return (
    <>
      <title>Guardado · Finanzas</title>
      <div className="flex flex-1 flex-col items-center justify-center text-center">
        <Check aria-hidden className="size-10 text-primary" strokeWidth={1.8} />
        <h1
          ref={heading}
          tabIndex={-1}
          className="mt-2 text-[min(48px,11vw)] leading-tight font-semibold tracking-[-0.03em] text-heading outline-none"
        >
          <span className="sr-only">Guardado: </span>
          <span>{formatMoney(cents)}</span>
        </h1>
        <p className="mt-1 text-secondary-foreground wrap-anywhere">{summary}</p>
      </div>
      <div inert={isResting}>
        <FormError message={undo.error ? errorMessage(undo.error) : undefined} />
        <Button variant="primary" disabled={undo.isPending} onClick={onDone}>
          Listo
        </Button>
        <Button
          variant="text"
          className="mt-2 w-full text-[17px]"
          disabled={undo.isPending}
          onClick={() => undo.mutate()}
        >
          {undo.isPending ? "Deshaciendo…" : "Deshacer"}
        </Button>
        {onSaveTemplate && (
          <Button
            variant="text"
            className="w-full text-[17px]"
            disabled={undo.isPending}
            onClick={onSaveTemplate}
          >
            Guardar como plantilla
          </Button>
        )}
      </div>
    </>
  );
}
