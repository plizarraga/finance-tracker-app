type Loadable = {
  data: unknown;
  error: unknown;
  isFetching: boolean;
  refetch: () => Promise<unknown>;
};

/**
 * Varias consultas que se muestran juntas. Solo cuenta como falla la que no tiene nada que enseñar:
 * si lo que falló fue actualizar, se queda lo que ya estaba.
 */
export function combineQueries(queries: Loadable[]) {
  const failed = queries.filter((query) => query.error && query.data === undefined);
  return {
    error: failed[0]?.error,
    isRetrying: failed.some((query) => query.isFetching),
    onRetry: () => failed.forEach((query) => void query.refetch()),
  };
}
