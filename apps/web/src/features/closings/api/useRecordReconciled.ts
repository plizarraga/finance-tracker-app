import { useQueries, useQueryClient } from "@tanstack/react-query";
import { isReconciled } from "../utils/progress.ts";
import { recordQuery } from "./closing-writes.ts";
import { type ClosingView, checkKey } from "./useClosing.ts";

/**
 * Una corrección puede hacer cuadrar una cuenta sin que nadie vuelva a responder: se repite su respuesta para que
 * quede registrado cuándo cuadró. Una respuesta de otro día no se repite: diría que hoy hay lo mismo.
 */
export function useRecordReconciled(view: ClosingView) {
  const queryClient = useQueryClient();
  const unrecorded = view.rows.filter(
    (row) => isReconciled(row) && !row.answerReconciled && row.answeredDate === view.today,
  );
  useQueries({
    queries: (view.isConfirmed ? unrecorded : []).map((row) =>
      recordQuery(queryClient, checkKey(view, row), row),
    ),
  });
}
