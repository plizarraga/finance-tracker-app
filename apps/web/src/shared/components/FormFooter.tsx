import type { ReactNode } from "react";
import { FormError } from "./FormError.tsx";

/**
 * El pie de un formulario: su error y sus botones. En el teléfono baja hasta el borde de la pantalla; en la
 * computadora va a 24 px de lo último, y ese hueco es el del error: cabe en un renglón sin mover el botón.
 */
export const FormFooter = (props: { error: string | undefined; children: ReactNode }) => (
  <div className="mt-auto pt-4 md:mt-4 lg:mt-0 lg:pt-0">
    <FormError message={props.error} className="lg:min-h-6 lg:py-0.5" />
    {props.children}
  </div>
);
