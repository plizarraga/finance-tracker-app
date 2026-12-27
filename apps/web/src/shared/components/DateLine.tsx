import { daysBetween } from "contract";
import { cn } from "@/shared/utils/cn";
import { shortDate } from "@/shared/utils/dates";

const TONES = {
  /** Ya pasó. */
  past: "border-switch-off bg-switch-off",
  /** Falta. */
  next: "border-switch-off bg-card",
  /** La que importa, y falta. */
  primary: "border-primary bg-card",
  destructive: "border-destructive bg-destructive",
  income: "border-income bg-income",
};

export type DatePoint = { label: string; date: string; tone: keyof typeof TONES };

type Props = {
  /** De qué son las fechas, para el lector de pantalla. */
  label: string;
  /** Dos o tres fechas. La primera y la última son las orillas de la línea. */
  points: DatePoint[];
  today: string;
};

/**
 * Unas fechas a lo largo de una línea, y por dónde va hoy. La línea es apoyo visual: el lector de
 * pantalla lee las fechas, y lo que falta o ya pasó lo dice el texto de al lado.
 */
export function DateLine({ label, points, today }: Props) {
  const sorted = points.toSorted((a, b) => a.date.localeCompare(b.date));
  const start = sorted[0]?.date ?? today;
  const days = Math.max(1, daysBetween(start, sorted.at(-1)?.date ?? today));
  const position = (date: string) =>
    `${Math.min(1, Math.max(0, daysBetween(start, date) / days)) * 100}%`;
  const now = { left: position(today) };

  return (
    <div className="rounded-card bg-card p-4">
      <div aria-hidden className="relative mx-[7px] mt-6 mb-3.5 h-1.5 rounded-full bg-segment">
        <span
          className="absolute inset-y-0 left-0 rounded-full bg-switch-off"
          style={{ width: now.left }}
        />
        {sorted.map((point) => (
          <span
            key={`${point.label} ${point.date}`}
            className={cn(
              "absolute top-1/2 size-3.5 -translate-1/2 rounded-full border-3",
              TONES[point.tone],
            )}
            style={{ left: position(point.date) }}
          />
        ))}
        {!points.some(({ date }) => date === today) && (
          <span
            className="absolute -top-1 h-3.5 w-1 -translate-x-1/2 rounded-full bg-foreground ring-2 ring-card"
            style={now}
          />
        )}
        <span
          className="absolute bottom-3.5 -translate-x-1/2 text-xs leading-4 font-semibold"
          style={now}
        >
          Hoy
        </span>
      </div>
      <ul aria-label={label} className="relative h-10 text-sm leading-5 text-muted-foreground">
        {sorted.map((point, index) => {
          const isFirst = index === 0;
          const isLast = index === sorted.length - 1;
          const isMiddle = !isFirst && !isLast;
          return (
            <li
              key={`${point.label} ${point.date}`}
              className={cn(
                "absolute top-0 whitespace-nowrap",
                isFirst && "left-0",
                isLast && "right-0 text-right",
                isMiddle && "-translate-x-1/2 text-center",
              )}
              // Los 96 px son lo que ocupa el texto de cada orilla: el de en medio nunca se le encima.
              style={isMiddle ? { left: `clamp(96px, ${position(point.date)}, 100% - 96px)` } : {}}
            >
              {point.label}{" "}
              <span
                className={cn("block text-foreground", isMiddle ? "font-semibold" : "font-medium")}
              >
                {shortDate(point.date)}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
