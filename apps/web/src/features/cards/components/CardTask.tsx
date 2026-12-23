import { Fragment, type ReactNode } from "react";
import { BackButton } from "@/shared/components/BackButton";
import { EmptyState } from "@/shared/components/EmptyState";
import { FormSkeleton } from "@/shared/components/FormSkeleton";
import { LoadError } from "@/shared/components/LoadError";
import { type CardView, useCard } from "../api/useCard.ts";
import { cardPath } from "../card-paths.ts";

/** Una tarea de la tarjeta, a pantalla completa: arriba, cerrar; lo demás, cuando ya se sabe de cuál es. */
export function CardTask({ children }: { children: (view: CardView) => ReactNode }) {
  const { id, view, isMissing, error, retry } = useCard();

  function content() {
    // Cada tarjeta con su formulario: lo tecleado para una no pasa a otra.
    if (view) return <Fragment key={id}>{children(view)}</Fragment>;
    if (isMissing) {
      return (
        <EmptyState title="Esta tarjeta no existe">Vuelve a Cuentas para elegir otra.</EmptyState>
      );
    }
    if (error) return <LoadError error={error} {...retry} />;
    return <FormSkeleton label="Cargando la tarjeta" rows={2} />;
  }

  return (
    <>
      <title>Tarjeta · Finanzas</title>
      <header className="-mx-1 flex min-h-12 items-center">
        <BackButton isClose fallback={cardPath(id)} />
      </header>
      {content()}
    </>
  );
}
