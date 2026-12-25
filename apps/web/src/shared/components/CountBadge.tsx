type Props = {
  count: number;
  /** Lo que se lee en voz alta después del número: «conectados». */
  label: string;
};

/** Cuántos hay en una fila que lleva a ellos. Es un extra: sin ninguno no se ve nada. */
export function CountBadge({ count, label }: Props) {
  if (count === 0) return null;
  return (
    <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-icon px-1.5 text-sm font-medium text-foreground">
      <span aria-hidden>{count}</span>
      <span className="sr-only">
        {count} {label}
      </span>
    </span>
  );
}
