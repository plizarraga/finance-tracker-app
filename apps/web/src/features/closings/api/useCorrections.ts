import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { type ClosingHint, type Movement, monthEnd } from "contract";
import { ApiError } from "@/core/http/client";
import { reserveAttempt } from "@/core/http/create-once";
import type { ActionTask } from "@/core/notice/action-notice";
import { useActionNotice } from "@/core/notice/ActionNoticeProvider";
import {
  createMovement,
  deleteMovement,
  editMovement,
  type MovementContent,
  movementInput,
  restoreMovement,
} from "@/features/movements/api/movement-writes";
import { deleteArrived } from "@/features/templates/outbox/outbox";
import { monthName } from "@/shared/utils/dates";
import { formatMoney } from "@/shared/utils/money";
import { type CheckKey, setPending } from "./closing-writes.ts";
import type { ClosingRow } from "./useClosing.ts";

type HintAction = ClosingHint["action"];
type YieldAction = Extract<HintAction, { type: "create_income" }>;

/** Lo que se corrige con un toque desde el cierre. Todo se puede deshacer desde su aviso. */
export function useCorrections(key: CheckKey, { account, differenceCents }: ClosingRow) {
  const queryClient = useQueryClient();
  const notice = useActionNotice();
  const start = (id: string, task: Omit<ActionTask, "key">) =>
    void notice.start({ key: `closing:${account.id}:${id}`, ...task });

  /** Lo que se confirma en una hoja: termina con la acción. `false` si esa misma sigue a medias. */
  const startConfirmed = (id: string, task: Omit<ActionTask, "key">) =>
    new Promise<boolean>((resolve, reject) => {
      const run = async () => {
        try {
          await task.run();
          resolve(true);
        } catch (error) {
          reject(error);
          throw error;
        }
      };
      if (!notice.start({ key: `closing:${account.id}:${id}`, ...task, run })) resolve(false);
    });

  function creation(content: MovementContent, done: string): Omit<ActionTask, "key"> {
    // El `id` se aparta aquí: repetirlo tras un fallo no lo registra dos veces.
    const attempt = reserveAttempt(queryClient, content);
    return {
      running: "Registrando…",
      done,
      failed: "No se registró.",
      run: () => createMovement(queryClient, attempt.id, attempt.content),
      undo: () => deleteMovement(queryClient, attempt.id),
    };
  }

  return {
    remove: (movement: Movement, title: string) =>
      start(`remove:${movement.id}`, {
        running: "Borrando…",
        done: `Se borró «${title}»`,
        failed: `No se borró «${title}».`,
        run: () => deleteArrived(queryClient, movement.id),
        undo: () => restoreMovement(queryClient, movement),
      }),

    move: (movement: Movement, field: "accountId" | "toAccountId", title: string) =>
      start(`move:${movement.id}`, {
        running: "Cambiando…",
        done: `«${title}» ahora está en «${account.name}»`,
        failed: `No se cambió «${title}».`,
        run: () =>
          editMovement(
            queryClient,
            movement.id,
            movementInput({ ...movement, [field]: account.id }),
          ),
        undo: () => putBack(queryClient, movement),
      }),

    markPending: (movement: Movement, title: string) =>
      start(`pending:${movement.id}`, {
        running: "Apartando…",
        done: `«${title}» queda pendiente`,
        failed: "No se guardó.",
        run: () => setPending(queryClient, key, movement.id, true),
        undo: () => setPending(queryClient, key, movement.id, false),
      }),

    unmarkPending: (movementId: string, title: string) =>
      start(`appeared:${movementId}`, {
        running: "Guardando…",
        done: `«${title}» ya cuenta`,
        failed: "No se guardó.",
        run: () => setPending(queryClient, key, movementId, false),
        undo: () => setPending(queryClient, key, movementId, true),
      }),

    addYield: ({ cents, name, date }: YieldAction, categoryId: string) =>
      start(
        "yield",
        creation(
          { type: "income", cents, name, date, accountId: account.id, categoryId, note: "" },
          `Se registró el rendimiento de ${formatMoney(cents)}`,
        ),
      ),

    addAdjustment: () => {
      const cents = differenceCents ?? 0;
      const month = monthName(key.month).toLowerCase();
      // Cuenta en el mes que se cierra, salvo que la cuenta se haya abierto después.
      const end = monthEnd(key.month);
      const date = end < account.openingDate ? account.openingDate : end;
      return startConfirmed(
        "adjustment",
        creation(
          {
            type: "adjustment",
            cents,
            date,
            accountId: account.id,
            name: `Ajuste del cierre de ${month}`,
            note: "No se encontró qué faltaba o sobraba al cuadrar la cuenta.",
          },
          `Se registró un ajuste de ${formatMoney(Math.abs(cents))}`,
        ),
      );
    },
  };
}

/** Editar no regresa el corte que se le había puesto a una compra: esa se borra y se restaura tal como estaba. */
async function putBack(queryClient: QueryClient, movement: Movement) {
  if (!movement.statementDate) {
    return editMovement(queryClient, movement.id, movementInput(movement));
  }
  try {
    await deleteArrived(queryClient, movement.id);
  } catch (error) {
    // Ya se había borrado en un intento anterior.
    if (!(error instanceof ApiError) || error.status !== 404) throw error;
  }
  return restoreMovement(queryClient, movement);
}
