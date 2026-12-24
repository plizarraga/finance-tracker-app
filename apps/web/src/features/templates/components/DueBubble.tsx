import { cn } from "@/shared/utils/cn";

/** Más de esto ya no cabe en el círculo. El número completo va en el nombre del enlace. */
const MAX = 9;

/** Cuántas plantillas tocan, en la esquina de lo que la contiene: va encima, así que no mueve ni ensancha nada. */
export function DueBubble({ count, className }: { count: number; className: string }) {
  if (count === 0) return null;
  return (
    <span
      aria-hidden
      className={cn(
        "absolute flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-primary px-1 text-[11px] leading-none font-semibold text-card ring-2",
        className,
      )}
    >
      {count > MAX ? `${MAX}+` : count}
    </span>
  );
}
