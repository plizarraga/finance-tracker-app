import { Skeleton } from "@/components/ui/skeleton";
import { BigTotal } from "@/shared/components/BigTotal";
import type { Summary } from "../summary.ts";

/** Cuánto suma lo encontrado, cuántos son y su promedio. */
export function SummaryText({ summary }: { summary: Summary }) {
  return (
    <div aria-live="polite" className="px-2 pt-7 pb-5">
      <BigTotal cents={summary.cents} />
      <p className="mt-1.5 leading-[1.35] text-secondary-foreground">{summary.phrase}</p>
      {summary.others && <p className="mt-1 text-[15px] text-muted-foreground">{summary.others}</p>}
    </div>
  );
}

/** Lo mismo por llegar. */
export const SummarySkeleton = () => (
  <div className="px-2 pt-7 pb-5">
    <div className="flex h-[53px] items-center">
      <Skeleton className="h-9 w-48" />
    </div>
    <div className="mt-1.5 flex h-[23px] items-center">
      <Skeleton className="h-3.5 w-72 max-w-full" />
    </div>
  </div>
);
