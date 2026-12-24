import { useQueryClient } from "@tanstack/react-query";
import type { CardStatement } from "contract";
import { useActionNotice } from "@/core/notice/ActionNoticeProvider";
import { type CardKey, movePurchases } from "./card-writes.ts";

/** Regresa a su corte una compra que se había pasado al siguiente. Se puede deshacer. */
export function useReturnPurchase(card: CardKey, date: string) {
  const queryClient = useQueryClient();
  const notice = useActionNotice();
  return ({ id, name }: CardStatement["movedPurchases"][number]) => {
    const move = (to: "own" | "next") =>
      movePurchases(queryClient, card, date, { movementIds: [id], to });
    notice.start({
      key: `return:${id}`,
      running: "Regresando…",
      done: `«${name}» volvió a este corte`,
      failed: `No se regresó «${name}».`,
      run: () => move("own"),
      undo: () => move("next"),
    });
  };
}
