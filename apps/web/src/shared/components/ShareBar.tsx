import { cn } from "@/shared/utils/cn";

const TONES = { main: "bg-primary", soft: "bg-primary-muted" };

/** `share` va de 0 a 1. */
export type ShareSegment = { share: number; tone: keyof typeof TONES };

type Props = { className?: string } & (
  | {
      /** De 0 a 1. */
      share: number;
      /** Con qué se compara, de 0 a 1: una raya sobre la barra. */
      mark?: number | undefined;
      segments?: never;
    }
  | {
      /** En qué se reparte la barra, de izquierda a derecha. Lo que sobra queda vacío. */
      segments: ShareSegment[];
      share?: never;
      mark?: never;
    }
);

/** Acompaña a la cifra de su fila, que dice lo mismo: por eso el lector de pantalla no la anuncia. */
export function ShareBar({ share, mark, segments, className }: Props) {
  if (segments) {
    return (
      <span
        aria-hidden
        className={cn("flex h-3 gap-0.5 overflow-hidden rounded-full bg-segment", className)}
      >
        {segments.map(
          ({ share: part, tone }) =>
            part > 0 && (
              <span
                key={tone}
                className={cn("min-w-1", TONES[tone])}
                style={{ width: percent(part) }}
              />
            ),
        )}
      </span>
    );
  }
  return (
    <span aria-hidden className={cn("relative block h-2 rounded-full bg-icon", className)}>
      {share > 0 && (
        <span
          className="absolute inset-y-0 left-0 min-w-2 rounded-full bg-primary"
          style={{ width: percent(share) }}
        />
      )}
      {mark !== undefined && (
        <span
          className="absolute -inset-y-1 w-0.5 -translate-x-1/2 rounded-full bg-foreground ring-2 ring-card"
          style={{ left: percent(mark) }}
        />
      )}
    </span>
  );
}

const percent = (share: number) => `${share * 100}%`;
