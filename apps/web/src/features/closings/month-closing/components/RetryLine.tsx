import { Button } from "@/components/ui/button";
import { cn } from "@/shared/utils/cn";

type Props = { message: string; isRetrying: boolean; onRetry: () => void; className?: string };

/** Lo que falló y no impide seguir con lo demás de la pantalla. */
export function RetryLine({ message, isRetrying, onRetry, className }: Props) {
  return (
    <div className={cn("flex flex-wrap items-center gap-x-4 px-2 gap-y-2", className)}>
      <p role="alert" className="text-secondary-foreground">
        {message}
      </p>
      <Button disabled={isRetrying} onClick={onRetry}>
        Reintentar
      </Button>
    </div>
  );
}
