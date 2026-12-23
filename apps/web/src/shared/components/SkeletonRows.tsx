import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/shared/utils/cn";

const TITLES = ["w-23", "w-[78px]", "w-27", "w-14", "w-[62px]", "w-25", "w-11"];

type Props = { count: number; detail?: boolean; amount?: boolean; className?: string };

/** Filas por llegar, del mismo alto que las de verdad. */
export function SkeletonRows({ count, detail = false, amount = true, className }: Props) {
  return Array.from({ length: count }, (_, i) => (
    <div key={i} className={cn("flex h-16 items-center justify-between gap-4 border-b", className)}>
      <span className="grid gap-2">
        <Skeleton className={cn("h-3.5", TITLES[i % TITLES.length])} />
        {detail && <Skeleton className="h-2.5 w-15" />}
      </span>
      {amount && <Skeleton className="h-3.5 w-19" />}
    </div>
  ));
}
