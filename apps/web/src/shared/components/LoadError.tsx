import { Button } from "@/components/ui/button";
import { errorMessage } from "@/core/http/client";

type Props = { error: unknown; isRetrying: boolean; onRetry: () => void };

/** Lo que se ve en lugar de unos datos que no llegaron. */
export function LoadError({ error, isRetrying, onRetry }: Props) {
  return (
    <div className="mt-8">
      <p role="alert" className="mb-5 px-2 text-secondary-foreground">
        {errorMessage(error)}
      </p>
      <Button variant="primary" disabled={isRetrying} onClick={onRetry}>
        Reintentar
      </Button>
    </div>
  );
}
