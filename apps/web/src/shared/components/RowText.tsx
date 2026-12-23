import type { ReactNode } from "react";
import { cn } from "@/shared/utils/cn";

type Props = { title: string; detail?: ReactNode; isDestructive?: boolean };

/** Lo de la izquierda en una fila: un nombre y, debajo, su detalle. Un nombre largo usa dos renglones. */
export function RowText({ title, detail, isDestructive = false }: Props) {
  return (
    <span className="min-w-0 flex-1 py-2.5 wrap-anywhere">
      <span
        className={cn(
          "line-clamp-2 leading-[1.35] font-medium",
          isDestructive && "text-destructive",
        )}
      >
        {title}
      </span>
      {detail && <span className="line-clamp-2 text-sm text-muted-foreground">{detail}</span>}
    </span>
  );
}
