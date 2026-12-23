import type { ReactNode } from "react";

/** Un esqueleto: a la vista, la forma de lo que viene; para el lector de pantalla, solo `label`. */
export function Loading({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <p role="status" className="sr-only">
        {label}
      </p>
      <div aria-hidden>{children}</div>
    </>
  );
}
