import { useQueryClient } from "@tanstack/react-query";
import { MOVEMENT_TYPE_LABELS } from "contract";
import { useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { isRejection, isUnresolved } from "@/core/http/client";
import { useActionNotice } from "@/core/notice/ActionNoticeProvider";
import { shortMoney } from "@/shared/utils/money";
import {
  type MovementContent,
  type MovementWriter,
  onlineWriter,
  type SavedMovement,
  savedText,
  type SaveResult,
} from "./movement-writes.ts";

type Options = {
  /** Cómo se llama en el aviso. */
  titleOf: (content: MovementContent) => string;
  /** Lo que además dice el aviso. */
  noteOf?: (content: MovementContent) => string | undefined;
  /** Sin ella, directo a la API. */
  writer?: MovementWriter | undefined;
  /** El de uno que ya existe y se corrige. */
  id?: string | undefined;
};

/**
 * Registrar un movimiento desde un formulario. El `id` es del formulario: reintentarlo o corregirlo no crea
 * otro.
 */
export function useNewMovement({ titleOf, noteOf, writer, id: knownId }: Options) {
  const queryClient = useQueryClient();
  const { reserve, create, remove } = writer ?? onlineWriter(queryClient);
  const notice = useActionNotice();
  const [newId] = useState(() => knownId ?? crypto.randomUUID());
  const [isUnsaved, setIsUnsaved] = useState(false);
  const attempt = useRef<SavedMovement & { key?: string }>(undefined);
  const inFlight = useRef<Promise<SaveResult>>(undefined);
  const isOnScreen = useRef(true);

  /** `key` es lo que hay en el formulario: si no cambió y no se sabe si llegó, se manda otra vez lo mismo, aunque ya sea otro día. */
  async function save(key: string, contentOf: () => MovementContent) {
    if (attempt.current?.key !== key) {
      const id = attempt.current?.id ?? newId;
      attempt.current = { key, ...reserve({ id, content: contentOf() }) };
    }
    const { id, content } = attempt.current;
    setIsUnsaved(false);
    inFlight.current = create(id, content, () => isOnScreen.current);
    try {
      await inFlight.current;
    } catch (error) {
      setIsUnsaved(isUnresolved(error));
      // No se aceptó: la próxima vez se arma otra vez, con el mismo `id`. La plantilla pudo haber avanzado.
      if (isRejection(error)) attempt.current = { id, content };
      throw error;
    } finally {
      inFlight.current = undefined;
    }
  }

  /** Se cuenta en la pantalla que sigue, con «Deshacer». `request` es el guardado que ya se mandó. */
  function announce(
    { id, content }: SavedMovement,
    request: Promise<SaveResult> = Promise.resolve("sent"),
  ) {
    let sent: Promise<SaveResult> | undefined = request;
    const title = titleOf(content) || MOVEMENT_TYPE_LABELS[content.type];
    notice.start({
      key: `capture:${id}`,
      running: "Guardando…",
      done: (result) =>
        `${title}, ${shortMoney(content.cents)} ${savedText(result, noteOf?.(content))}`,
      failed: `No se guardó ${title}.`,
      run: () => {
        const current = sent ?? create(id, content);
        sent = undefined;
        return current;
      },
      undo: () => remove(id),
      showOnNext: true,
    });
  }

  const handOver = useEffectEvent(() => {
    if (inFlight.current && attempt.current) announce(attempt.current, inFlight.current);
  });
  // Se salió a medio guardar. Va antes de que la otra pantalla se presente al aviso.
  useLayoutEffect(() => {
    isOnScreen.current = true;
    return () => {
      isOnScreen.current = false;
      handOver();
    };
  }, []);

  return { isUnsaved, save, announce, latest: () => attempt.current };
}
