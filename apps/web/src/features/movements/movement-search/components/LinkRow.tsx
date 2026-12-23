import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { RowText } from "@/shared/components/RowText";

type Props = { to: string; title: string; detail?: string; children?: ReactNode };

/** Una fila que abre algo. `children` es la cifra, si lleva. */
export function LinkRow({ to, title, detail, children }: Props) {
  return (
    <li className="border-b">
      <Link
        to={to}
        className="flex min-h-[63px] items-center justify-between gap-4 transition-opacity active:opacity-55"
      >
        <RowText title={title} detail={detail} />
        <span className="flex shrink-0 items-center gap-1.5 font-medium">
          {children}
          <ChevronRight
            aria-hidden
            className="size-[18px] text-muted-foreground"
            strokeWidth={1.8}
          />
        </span>
      </Link>
    </li>
  );
}
