import { ChevronRight } from "lucide-react";
import { Link } from "react-router";

type Props = { label: string; value: string; to?: string };

/** Un dato de la tarjeta. Con `to`, se toca para cambiarlo. */
export function CardFact({ label, value, to }: Props) {
  const content = (
    <>
      <span className="min-w-0 py-2 wrap-anywhere text-secondary-foreground">{label}</span>{" "}
      <span className="flex shrink-0 items-center gap-1.5 font-medium">
        {value}
        {to && (
          <ChevronRight
            aria-hidden
            className="size-[18px] text-muted-foreground"
            strokeWidth={1.8}
          />
        )}
      </span>
    </>
  );
  const className = "flex min-h-16 items-center justify-between gap-4";
  return (
    <li className="border-b">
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
