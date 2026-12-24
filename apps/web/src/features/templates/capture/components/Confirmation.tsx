import { useMutation } from "@tanstack/react-query";
import { Check, CircleAlert, Smartphone } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/core/http/client";
import { FormError } from "@/shared/components/FormError";
import { cn } from "@/shared/utils/cn";
import type { QueuedMovement } from "../../outbox/outbox-storage.ts";

/** «Deshacer» queda donde estaba «Guardar»: el segundo toque de un doble toque no debe caerle. */
const IGNORE_TAPS_MS = 600;

type Props = {
  /** Con el signo de su tipo. */
  amount: string;
  /** «Despensa, Banorte». */
  summary: string;
  /** «Es la del 1 de enero», si se adelantó una plantilla. */
  note: string | undefined;
  /** Sigue en el teléfono: todavía no está en la cuenta. */
  queued: QueuedMovement | undefined;
  onDone: () => void;
  onUndo: () => Promise<unknown>;
  /** Solo en lo que no salió de una plantilla. */
  onSaveTemplate?: () => void;
};

export function Confirmation(props: Props) {
  const { amount, summary, note, queued, onDone, onUndo, onSaveTemplate } = props;
  const { icon: Icon, tone, title, detail } = statusOf(queued);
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
      <title>{`${title} · Finanzas`}</title>
      <div className="flex flex-1 flex-col items-center justify-center text-center lg:pt-14 lg:pb-8">
        <Icon aria-hidden className={cn("size-10", tone)} strokeWidth={1.8} />
        <h1
          ref={heading}
          tabIndex={-1}
          className="mt-2 text-[min(48px,11vw)] leading-tight font-semibold tracking-[-0.03em] text-heading outline-none"
        >
          <span className="sr-only">{`${title}: `}</span>
          <span>{amount}</span>
        </h1>
        <p className="mt-1 text-secondary-foreground wrap-anywhere">{summary}</p>
        {note && <p className="mt-1 text-secondary-foreground">{note}</p>}
        {/* Siempre está: así el lector de pantalla cuenta que ya se envió o que no se pudo. */}
        <p role="status" className="mt-4 max-w-80 text-[15px] text-secondary-foreground">
          {detail}
        </p>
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

/** Qué pasó con lo que se registró. Cambia sola si se envía con la confirmación abierta. */
function statusOf(queued: QueuedMovement | undefined) {
  if (!queued) return { icon: Check, tone: "text-primary", title: "Guardado", detail: "" };
  if (queued.rejection) {
    return {
      icon: CircleAlert,
      tone: "text-destructive",
      title: "No se pudo enviar",
      detail: `No se pudo enviar. ${queued.rejection.message} Corrígelo desde Registrar.`,
    };
  }
  return {
    icon: Smartphone,
    tone: "text-secondary-foreground",
    title: "Por enviar",
    detail: "Quedó en el teléfono. Se va a enviar solo en cuanto se pueda.",
  };
}
