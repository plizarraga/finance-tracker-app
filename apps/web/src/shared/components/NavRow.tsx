import { ChevronRight } from "lucide-react";
import { Link } from "react-router";
import { RowText } from "./RowText.tsx";

type Props = { to: string; title: string; detail?: string | undefined; value?: string };

/** Una fila que abre otra pantalla. `value` es lo que está puesto ahora. */
export function NavRow({ to, title, detail, value }: Props) {
  return (
    <li className="border-b">
      <Link
        to={to}
        className="flex min-h-[63px] items-center justify-between gap-4 transition-opacity active:opacity-55"
      >
        <RowText title={title} detail={detail} />{" "}
        <span className="flex shrink-0 items-center gap-1.5 text-muted-foreground">
          {value}
          <ChevronRight aria-hidden className="size-[18px]" strokeWidth={1.8} />
        </span>
      </Link>
    </li>
  );
}
