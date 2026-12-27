import type { ReactNode } from "react";
import { cn } from "@/shared/utils/cn";

type Props = {
  title: string;
  /** Una marca junto al nombre. Va aparte del texto: nunca empieza sola un renglón ni se recorta con él. */
  mark?: ReactNode;
  detail?: ReactNode;
  /** El detalle usa los renglones que necesite: para cifras que no se deben recortar. */
  isDetailFull?: boolean;
  isDestructive?: boolean;
};

/** Lo de la izquierda en una fila: un nombre y, debajo, su detalle. Un nombre largo usa dos renglones. */
export function RowText(props: Props) {
  const { title, mark, detail, isDetailFull = false, isDestructive = false } = props;
  return (
    <span className="min-w-0 flex-1 py-2.5 wrap-anywhere">
      <span className="flex gap-2">
        <span
          className={cn(
            "line-clamp-2 leading-[1.35] font-medium",
            isDestructive && "text-destructive",
          )}
        >
          {title}
        </span>
        {mark}
      </span>
      {detail && (
        <span
          className={cn("text-sm text-muted-foreground", isDetailFull ? "block" : "line-clamp-2")}
        >
          {detail}
        </span>
      )}
    </span>
  );
}
