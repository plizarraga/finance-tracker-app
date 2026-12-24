import type { ComponentProps, ReactNode } from "react";
import { UnsentNote } from "@/features/templates/outbox/components/UnsentNote";
import { PeriodPicker } from "./PeriodPicker.tsx";

type Props = {
  period: ComponentProps<typeof PeriodPicker>;
  /** El total del periodo. En la computadora su lugar queda aunque falte. */
  children?: ReactNode;
};

/**
 * El periodo y su total. En la computadora el total va a la izquierda y el periodo a la derecha, siempre en el mismo
 * lugar: pasar entre Mes y Movimientos no mueve nada. El alto es el del resumen más alto, el de Mes cuando carga.
 */
export const PeriodHeader = ({ period, children }: Props) => (
  <div className="lg:relative lg:flex lg:flex-col">
    {/* Flota: el total usa todo el ancho y no se parte. */}
    <div className="lg:absolute lg:top-0 lg:right-0">
      <PeriodPicker {...period} />
    </div>
    <UnsentNote className="lg:order-last" />
    <div className="lg:min-h-[111px]">{children}</div>
  </div>
);
