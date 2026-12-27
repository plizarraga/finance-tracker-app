import { ChevronRight } from "lucide-react";
import { Link } from "react-router";
import { RowText } from "@/shared/components/RowText";
import { cn } from "@/shared/utils/cn";

const DOTS = {
  current: "bg-primary",
  next: "bg-primary-muted",
  available: "bg-segment inset-ring inset-ring-muted-foreground",
};

type Props = {
  /** El color de su parte en la barra. Sin barra, no lleva. */
  dot?: keyof typeof DOTS | undefined;
  title: string;
  detail?: string | undefined;
  value: string;
  to?: string;
};

/** Una parte del límite. Con `to`, se toca para cambiarla. */
export function LimitRow({ dot, title, detail, value, to }: Props) {
  const content = (
    <>
      {dot && <span aria-hidden className={cn("size-2.5 shrink-0 rounded-full", DOTS[dot])} />}
      <RowText title={title} detail={detail} isDetailFull />{" "}
      <span className="flex shrink-0 items-center gap-2 font-medium">
        {value}
        {to ? (
          <ChevronRight
            aria-hidden
            className="size-[18px] text-muted-foreground"
            strokeWidth={1.8}
          />
        ) : (
          <span aria-hidden className="w-[18px]" />
        )}
      </span>
    </>
  );
  const className = "flex min-h-18 items-center gap-3";
  return (
    <li>
      {to ? (
        <Link to={to} className={`${className} transition-opacity active:opacity-55`}>
          {content}
        </Link>
      ) : (
        <div className={className}>{content}</div>
      )}
    </li>
  );
}
