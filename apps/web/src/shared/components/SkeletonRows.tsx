import { Skeleton } from "@/components/ui/skeleton";
import { Card } from "./Card.tsx";
import { cn } from "@/shared/utils/cn";

const TITLES = ["w-23", "w-[78px]", "w-27", "w-14", "w-[62px]", "w-25", "w-11"];

type Props = {
  count: number;
  detail?: boolean;
  amount?: boolean;
  icon?: boolean;
  className?: string;
};

/** Una card con sus filas por llegar. */
export function SkeletonRows({
  count,
  detail = false,
  amount = true,
  icon = false,
  className,
}: Props) {
  return (
    <Card className={className}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex h-18 items-center gap-3.5">
          {icon && <Skeleton className="size-[46px] shrink-0 rounded-full" />}
          <span className="grid flex-1 gap-2">
            <Skeleton className={cn("h-3.5", TITLES[i % TITLES.length])} />
            {detail && <Skeleton className="h-2.5 w-15" />}
          </span>
          {amount && <Skeleton className="h-3.5 w-19" />}
        </div>
      ))}
    </Card>
  );
}
