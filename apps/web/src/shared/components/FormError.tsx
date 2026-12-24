import { cn } from "@/shared/utils/cn";

type Props = { message: string | undefined; className?: string };

/** El hueco siempre está, para que el mensaje no mueva el botón de lugar al aparecer. */
export function FormError({ message, className }: Props) {
  return (
    <p className={cn("min-h-10 px-2 py-2 text-sm text-destructive", className)}>
      {message && <span role="alert">{message}</span>}
    </p>
  );
}
