import type { ReactNode } from "react";

type Props = { title: string; action?: ReactNode; back?: ReactNode; children?: ReactNode };

/** Una pantalla: fila de acciones, título y contenido. Pone el título de la pestaña del navegador. */
export function Screen({ title, action, back, children }: Props) {
  return (
    <>
      <title>{`${title} · Finanzas`}</title>
      <header>
        <div className="-mx-3 flex h-12 items-center justify-between">
          <div>{back}</div>
          <div>{action}</div>
        </div>
        <h1 className="mt-2 text-[28px] leading-tight font-semibold tracking-[-0.5px] text-heading">
          {title}
        </h1>
      </header>
      {children}
    </>
  );
}
