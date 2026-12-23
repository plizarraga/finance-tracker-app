import type { ReactNode } from "react";

/** Un esqueleto: a la vista, la forma de lo que viene; para el lector de pantalla, solo `label`. */
export function Loading(props: { label: string; className?: string; children: ReactNode }) {
  return (
    <>
      <p role="status" className="sr-only">
        {props.label}
      </p>
      <div aria-hidden className={props.className}>
        {props.children}
      </div>
    </>
  );
}
