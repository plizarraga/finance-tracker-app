import { cn } from "@/shared/utils/cn";

type Props = {
  /** De 0 a 1. */
  share: number;
  /** Con qué se compara, de 0 a 1: una raya sobre la barra. */
  mark?: number | undefined;
  className?: string;
};

/** Acompaña a la cifra de su fila, que dice lo mismo: por eso el lector de pantalla no la anuncia. */
export const ShareBar = ({ share, mark, className }: Props) => (
  <span aria-hidden className={cn("relative block h-2 rounded-full bg-icon", className)}>
    <span
      className="absolute inset-y-0 left-0 min-w-2 rounded-full bg-primary"
      style={{ width: percent(share) }}
    />
    {mark !== undefined && (
      <span
        className="absolute -inset-y-1 w-0.5 -translate-x-1/2 rounded-full bg-foreground ring-2 ring-card"
        style={{ left: percent(mark) }}
      />
    )}
  </span>
);

const percent = (share: number) => `${share * 100}%`;
