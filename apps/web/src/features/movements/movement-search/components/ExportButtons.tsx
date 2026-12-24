import type { MovementFilters } from "contract";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/core/http/client";
import { useToday } from "@/shared/hooks/useToday";
import { useExport } from "../hooks/useExport.ts";
import { type Asked, useResults } from "../hooks/useResults.ts";
import { exportOf, type ExportFile, filtersOf, historyExport } from "../search-state.ts";

/** Se lleva en CSV lo que está a la vista, o todo. Cada botón dice qué va a bajar. */
export function ExportButtons({ search, label }: Asked) {
  const today = useToday();
  const { totals } = useResults(search);
  /** De lo que no tiene movimientos no se ofrece un archivo vacío. */
  const isEmpty = !totals.data?.length;
  const { mutate, isPending, error, variables } = useExport();
  // El renglón es del buscador: la etiqueta se recorta antes que empujarlo.
  const button = (file: ExportFile, filters: MovementFilters, variant: "outline" | "text") => (
    <Button
      variant={variant}
      className={variant === "outline" ? "min-w-0 shrink" : "shrink-0"}
      disabled={isPending}
      onClick={() => mutate({ filters, fileName: file.fileName })}
    >
      {variant === "outline" && <Download aria-hidden className="size-5" strokeWidth={1.8} />}
      <span className="truncate">
        {isPending && variables.fileName === file.fileName ? "Descargando…" : file.label}
      </span>
    </Button>
  );
  return (
    <div className="min-w-0 flex-1">
      <div className="flex items-center justify-end">
        {button(historyExport(today), {}, "text")}
        {!isEmpty && button(exportOf(search, label), filtersOf(search), "outline")}
      </div>
      {error && (
        <p role="alert" className="px-4 pt-2 text-right text-sm text-destructive">
          {errorMessage(error)}
        </p>
      )}
    </div>
  );
}
