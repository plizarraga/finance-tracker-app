import { Fragment, type ReactNode } from "react";
import { BackButton } from "@/shared/components/BackButton";
import { EmptyState } from "@/shared/components/EmptyState";
import { FormSkeleton } from "@/shared/components/FormSkeleton";
import { LoadError } from "@/shared/components/LoadError";
import { Screen } from "@/shared/components/Screen";
import { useIsDesktop } from "@/shared/hooks/useMediaQuery";
import { type CardView, useCard } from "../api/useCard.ts";
import { cardPath } from "../card-paths.ts";

type Props = {
  /** En la computadora, con el nombre de la tarjeta. En el teléfono el título es la pregunta (`TaskTitle`). */
  title: (card: string) => string;
  children: (view: CardView) => ReactNode;
};

/** Una tarea de la tarjeta, a pantalla completa: arriba, cerrar; lo demás, cuando ya se sabe de cuál es. */
export function CardTask({ title, children }: Props) {
  const { id, account, view, isMissing, error, retry } = useCard();
  const isDesktop = useIsDesktop();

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

  const back = <BackButton isClose fallback={cardPath(id)} />;
  if (isDesktop) {
    return (
      <Screen title={account ? title(account.name) : "Tarjeta"} back={back}>
        {content()}
      </Screen>
    );
  }
  return (
    <>
      <title>Tarjeta · Finanzas</title>
      <header className="-mx-1 flex min-h-12 items-center">{back} </header>
      {content()}
    </>
  );
}
