import { useQueryClient } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { outboxOf } from "./outbox.ts";

export function useOutbox() {
  const outbox = outboxOf(useQueryClient());
  const state = useSyncExternalStore(outbox.subscribe, outbox.getState);
  return { ...state, outbox };
}
