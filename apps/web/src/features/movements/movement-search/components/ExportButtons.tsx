import type { MovementFilters } from "contract";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/core/http/client";
import { useExport } from "../hooks/useExport.ts";
import type { Asked } from "../hooks/useResults.ts";
import { exportOf, type ExportFile, filtersOf } from "../search-state.ts";

const EVERYTHING: ExportFile = {
  label: "Descargar todo el historial",
  fileName: "movimientos.csv",
};

type Props = Asked & {
  /** De lo que no tiene movimientos no se ofrece un archivo vacío. */
  isEmpty: boolean;
};

/** Se lleva en CSV lo que está a la vista, o todo. Cada botón dice qué va a bajar. */
export function ExportButtons({ search, label, isEmpty }: Props) {
  const { mutate, isPending, error, variables } = useExport();
  const button = (file: ExportFile, filters: MovementFilters, variant: "outline" | "text") => (
    <Button
      variant={variant}
      className="max-w-full"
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
    <div className="flex max-w-[440px] flex-col items-end">
      {error && (
        <p role="alert" className="px-4 py-2 text-sm text-destructive">
          {errorMessage(error)}
        </p>
      )}
      {!isEmpty && button(exportOf(search, label), filtersOf(search), "outline")}
      {button(EVERYTHING, {}, "text")}
    </div>
  );
}
