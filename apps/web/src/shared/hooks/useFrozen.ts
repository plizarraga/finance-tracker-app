import { useState } from "react";

/** El último valor de antes de congelarse: lo que se está tocando no cambia de lugar. */
export function useFrozen<T>(value: T, isFrozen: boolean): T {
  const [kept, setKept] = useState(value);
  if (isFrozen || kept === value) return kept;
  setKept(value);
  return value;
}
