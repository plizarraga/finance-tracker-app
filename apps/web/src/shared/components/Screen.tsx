import type { ReactNode } from "react";

type Props = { title: string; action?: ReactNode; back?: ReactNode; children?: ReactNode };

/**
 * Una pantalla: título, su acción y el contenido. Con botón de volver, el título baja a su propia fila.
 * Pone el título de la pestaña del navegador.
 */
export function Screen({ title, action, back, children }: Props) {
  const heading = (
    <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.5px] text-heading">
      {title}
    </h1>
  );
  return (
    <>
      <title>{`${title} · Finanzas`}</title>
      <header>
        <div className="-mr-3 flex min-h-12 items-center justify-between">
          {back ? <div className="-ml-3">{back}</div> : heading}
          {action}
        </div>
        {back && <div className="mt-2">{heading}</div>}
      </header>
      {children}
    </>
  );
}
