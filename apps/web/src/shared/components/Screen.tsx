import type { ReactNode } from "react";
import { cn } from "@/shared/utils/cn";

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
          <h1 className="min-w-0 text-[28px] leading-tight font-semibold tracking-[-0.5px] wrap-anywhere text-heading">
            {heading || title}
          </h1>
        </div>
        {action}
      </header>
      {children}
    </>
  );
}
