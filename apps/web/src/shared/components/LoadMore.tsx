import type { InfiniteQueryObserverResult } from "@tanstack/react-query";
import { useEffect, useEffectEvent, useRef } from "react";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/core/http/client";

/** Qué tan lejos del final empieza a cargar la página siguiente. */
const AHEAD = "600px";

type Props = {
  query: Pick<
    InfiniteQueryObserverResult,
    "hasNextPage" | "isFetching" | "isFetchingNextPage" | "isFetchNextPageError" | "error"
  > & { fetchNextPage: () => Promise<unknown> };
};

/** El final de una lista por páginas. Tras una falla espera a que la persona reintente. */
export function LoadMore({ query }: Props) {
  const { hasNextPage, isFetching, isFetchingNextPage, isFetchNextPageError, error } = query;
  const end = useRef<HTMLDivElement>(null);
  const loadNext = useEffectEvent(() => void query.fetchNextPage());
  const isWaiting = hasNextPage && !isFetching && !isFetchNextPageError;

  // Cada página nueva vuelve a observar: si el final sigue a la vista, pide otra.
  useEffect(() => {
    if (!isWaiting || !end.current) return;
    const observer = new IntersectionObserver(
      (entries) => entries.some((entry) => entry.isIntersecting) && loadNext(),
      { rootMargin: AHEAD },
    );
    observer.observe(end.current);
    return () => observer.disconnect();
  }, [isWaiting]);

  if (!hasNextPage) return null;
  const failed = isFetchNextPageError && !isFetchingNextPage;
  return (
    <div ref={end} className="flex flex-col items-center py-3">
      {failed && (
        <p role="alert" className="py-2 text-center text-sm text-destructive">
          {errorMessage(error)}
        </p>
      )}
      <Button
        variant="text"
        disabled={isFetchingNextPage}
        onClick={() => void query.fetchNextPage()}
      >
        {isFetchingNextPage ? "Cargando…" : failed ? "Reintentar" : "Ver anteriores"}
      </Button>
    </div>
  );
}
