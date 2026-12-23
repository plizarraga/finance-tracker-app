import type { ReactNode } from "react";
import { Card } from "@/shared/components/Card";
import { cn } from "@/shared/utils/cn";

/** Un número se alinea a la derecha, igual que sus celdas. */
export type Column = { label: string; className?: string; isNumber?: boolean };

type Props = { caption: string; columns: Column[]; children: ReactNode };

/** La tabla de resultados: cada fila es un enlace. `caption` la nombra para el lector de pantalla. */
export const ResultTable = ({ caption, columns, children }: Props) => (
  <Card className="overflow-hidden">
    <table className="w-full table-fixed">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr className="h-12 text-left text-sm text-muted-foreground">
          {columns.map(({ label, className, isNumber }) => (
            <th
              key={label}
              scope="col"
              className={cn("pr-4 font-normal last:pr-0", isNumber && "text-right", className)}
            >
              {label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y border-t">{children}</tbody>
    </table>
  </Card>
);

/** El enlace de la celda principal, estirado para que toda la fila se pueda tocar. */
export const ROW_LINK =
  "flex min-h-16 items-center gap-3.5 font-medium outline-none after:absolute after:inset-0 after:-mx-4 after:transition-colors hover:after:bg-foreground/[0.03] focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-primary";
export const ROW = "relative transition-opacity active:opacity-55";
export const CELL = "py-2 pr-4 leading-[1.35] wrap-anywhere text-secondary-foreground";
export const NUMBER_CELL = "text-right font-medium whitespace-nowrap tabular-nums";
