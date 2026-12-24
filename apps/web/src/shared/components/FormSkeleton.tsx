import { Skeleton } from "@/components/ui/skeleton";
import { Loading } from "./Loading.tsx";
import { SkeletonRows } from "./SkeletonRows.tsx";

/** Un formulario por llegar: sus filas y el botón de Guardar. */
export function FormSkeleton({ label, rows }: { label: string; rows: number }) {
  return (
    <Loading label={label} className="mt-3 flex flex-1 flex-col">
      <SkeletonRows count={rows} />
      <Skeleton className="mt-auto mb-14 h-14 w-full rounded-full md:mt-14 lg:mt-6" />
    </Loading>
  );
}
