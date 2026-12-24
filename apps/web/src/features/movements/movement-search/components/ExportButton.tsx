import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/core/http/client";
import { useExport } from "../hooks/useExport.ts";
import { type Asked, useResults } from "../hooks/useResults.ts";
import { exportOf, filtersOf } from "../search-state.ts";

/** Se lleva en CSV lo que está a la vista, y dice qué va a bajar. De lo que no tiene movimientos no hay archivo. */
export function ExportButton({ search, label }: Asked) {
  const { totals } = useResults(search);
  const { mutate, isPending, error } = useExport();
  if (!totals.data?.length) return null;
  const file = exportOf(search, label);
  return (
    <div className="min-w-0 flex-1">
      <div className="flex items-center justify-end">
        {/* El renglón es del buscador: la etiqueta se recorta antes que empujarlo. */}
        <Button
          variant="outline"
          className="min-w-0 shrink"
          disabled={isPending}
          onClick={() => mutate({ filters: filtersOf(search), fileName: file.fileName })}
        >
          <Download aria-hidden className="size-5" strokeWidth={1.8} />
          <span className="truncate">{isPending ? "Descargando…" : file.label}</span>
        </Button>
      </div>
      {error && (
        <p role="alert" className="px-4 pt-2 text-right text-sm text-destructive">
          {errorMessage(error)}
        </p>
      )}
    </div>
  );
}
