import { useQueryClient } from "@tanstack/react-query";
import { MOVEMENT_TYPE_LABELS } from "contract";
import { useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { isUnresolved } from "@/core/http/client";
import { reserveAttempt } from "@/core/http/create-once";
import { useActionNotice } from "@/core/notice/ActionNoticeProvider";
import { shortMoney } from "@/shared/utils/money";
import { createMovement, deleteMovement, type MovementContent } from "./movement-writes.ts";

export type SavedMovement = { id: string; content: MovementContent };

/**
 * Registrar un movimiento desde un formulario. El `id` es del formulario: reintentarlo o corregirlo no crea
 * otro. `titleOf` es cómo se llama en el aviso.
 */
export function useNewMovement(titleOf: (content: MovementContent) => string) {
  const queryClient = useQueryClient();
  const notice = useActionNotice();
  const [newId] = useState(() => crypto.randomUUID());
  const [isUnsaved, setIsUnsaved] = useState(false);
  const attempt = useRef<SavedMovement & { key: string }>(undefined);
  const inFlight = useRef<Promise<unknown>>(undefined);

  /** `key` es lo que hay en el formulario: si no cambió, se manda otra vez lo mismo, aunque ya sea otro día. */
  async function save(key: string, contentOf: () => MovementContent) {
    if (attempt.current?.key !== key) {
      const id = attempt.current?.id ?? newId;
      attempt.current = { key, ...reserveAttempt(queryClient, contentOf(), id) };
    }
    const { id, content } = attempt.current;
    setIsUnsaved(false);
    inFlight.current = createMovement(queryClient, id, content);
    try {
      await inFlight.current;
    } catch (error) {
      setIsUnsaved(isUnresolved(error));
      throw error;
    } finally {
      inFlight.current = undefined;
    }
  }

  /** Se cuenta en la pantalla que sigue, con «Deshacer». `request` es el guardado que ya se mandó. */
  function announce({ id, content }: SavedMovement, request: Promise<unknown> = Promise.resolve()) {
    let sent: Promise<unknown> | undefined = request;
    const title = titleOf(content) || MOVEMENT_TYPE_LABELS[content.type];
    notice.start({
      key: `capture:${id}`,
      running: "Guardando…",
      done: `${title}, ${shortMoney(content.cents)} guardado`,
      failed: `No se guardó ${title}.`,
      run: () => {
        const current = sent ?? createMovement(queryClient, id, content);
        sent = undefined;
        return current;
      },
      undo: () => deleteMovement(queryClient, id),
      showOnNext: true,
    });
  }

  const handOver = useEffectEvent(() => {
    if (inFlight.current && attempt.current) announce(attempt.current, inFlight.current);
  });
  // Se salió a medio guardar. Va antes de que la otra pantalla se presente al aviso.
  useLayoutEffect(() => () => handOver(), []);

  return { isUnsaved, save, announce, latest: () => attempt.current };
}
