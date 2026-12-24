import type { ReactNode } from "react";
import { cn } from "@/shared/utils/cn";
import { ScreenTitle } from "./ScreenTitle.tsx";

type Props = {
  title: string;
  /** Lo que se ve en lugar del título, cuando el título también es un botón. */
  heading?: ReactNode;
  action?: ReactNode;
  back?: ReactNode;
  children?: ReactNode;
};

/**
 * Una pantalla: título, su acción y el contenido. El botón de volver va a la izquierda del título.
 * Pone el título de la pestaña del navegador.
 */
export function Screen({ title, heading, action, back, children }: Props) {
  return (
    <>
      <title>{`${title} · Finanzas`}</title>
      <header className="-mr-1 flex min-h-12 items-center justify-between">
        <div className={cn("flex min-w-0 items-center gap-1 pl-2", back && "-ml-3 pl-0")}>
          {back}
          <ScreenTitle className="min-w-0">{heading || title}</ScreenTitle>
        </div>
        {action}
      </header>
      {children}
    </>
  );
}
