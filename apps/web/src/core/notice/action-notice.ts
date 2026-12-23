import { ApiError, errorMessage, isUnresolved } from "../http/client.ts";

/** Lo que se hace con un toque y se cuenta en un aviso. */
export type ActionTask = {
  /** Qué se tocó: dos toques seguidos con la misma llave son uno. */
  key: string;
  running: string;
  done: string;
  /** Al terminar: si no hubo nada que hacer, qué se dice en vez de `done`. Entonces no se deshace. */
  unchanged?: () => string | undefined;
  /** Lo primero que se dice si no se pudo: «No se guardó.» */
  failed: string;
  /** Repetirla debe pedir exactamente lo mismo: así reintentar no duplica. */
  run: () => Promise<unknown>;
  undo: () => Promise<unknown>;
  /** Se toca justo antes de cambiar de pantalla, y el aviso se ve en la que sigue. */
  showOnNext?: boolean;
};

type Phase = "running" | "done" | "failed" | "undoing";
type Current = {
  task: ActionTask;
  phase: Phase;
  message: string;
  canRetry: boolean;
  canUndo: boolean;
};
export type NoticeState = {
  current: Current | undefined;
  /** Hay una acción a medias o recién terminada: lo que se toca no debe moverse de lugar. */
  isHolding: boolean;
};

/** Lo que tarda como mucho el segundo toque de un doble toque. */
export const HOLD_MS = 1_000;

/**
 * Una acción a la vez y su aviso. El aviso no se va por tiempo: se va al deshacer, al empezar otra acción o
 * al salir de la pantalla.
 */
export function createActionNotice() {
  let state: NoticeState = { current: undefined, isHolding: false };
  /** La pantalla del aviso; `undefined` es la siguiente a la que se entre. */
  let home: string | undefined;
  /** La pantalla a la vista; `undefined` si es una que no enseña avisos. */
  let here: string | undefined;
  let settled: { key: string; wasRetry: boolean } | undefined;
  /** Qué repite «Reintentar». */
  let failedKind: "run" | "undo" = "run";
  let timer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();

  function set(change: Partial<NoticeState>) {
    state = { ...state, ...change };
    listeners.forEach((listener) => listener());
  }

  const isBusy = () => state.current?.phase === "running" || state.current?.phase === "undoing";

  /** Retiene unos momentos más: el segundo toque puede llegar después de la respuesta. */
  function settle(current: Current | undefined, key: string, wasRetry: boolean) {
    settled = { key, wasRetry };
    clearTimeout(timer);
    timer = setTimeout(() => {
      settled = undefined;
      set({ isHolding: false });
    }, HOLD_MS);
    set({ current });
  }

  async function perform(task: ActionTask, kind: "run" | "undo", wasRetry: boolean) {
    const isUndo = kind === "undo";
    clearTimeout(timer);
    const message = isUndo ? "Deshaciendo…" : task.running;
    const phase = isUndo ? "undoing" : "running";
    set({ current: { task, phase, message, canRetry: false, canUndo: false }, isHolding: true });
    try {
      await task[kind]();
      const isGone = isUndo || (home !== undefined && home !== here);
      const unchanged = task.unchanged?.();
      const done: Current = {
        task,
        phase: "done",
        message: unchanged ?? task.done,
        canRetry: false,
        canUndo: unchanged === undefined,
      };
      settle(isGone ? undefined : done, task.key, wasRetry);
    } catch (error) {
      failedKind = kind;
      // Falló donde no se ve: que se diga en la siguiente que sí lo enseña.
      if (here === undefined) home = undefined;
      const canRetry = isUnresolved(error);
      const what = isUndo ? "No se deshizo." : task.failed;
      const hint = error instanceof ApiError ? "" : " Revisa tu internet.";
      const message = canRetry ? what + hint : errorMessage(error);
      settle({ task, phase: "failed", message, canRetry, canUndo: false }, task.key, wasRetry);
    }
  }

  return {
    getState: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    /** `false` si había otra a medias o fue el segundo toque de la misma. */
    start: (task: ActionTask): boolean => {
      if (isBusy() || settled?.key === task.key) return false;
      home = task.showOnNext ? undefined : here;
      void perform(task, "run", false);
      return true;
    },
    retry: () => {
      const { current } = state;
      if (current?.canRetry) void perform(current.task, failedKind, true);
    },
    undo: () => {
      const { current } = state;
      if (current?.canUndo && !settled?.wasRetry) {
        void perform(current.task, "undo", false);
      }
    },
    dismiss: () => {
      if (!isBusy()) set({ current: undefined });
    },
    /** Se llama al llegar a cada pantalla; sin nombre, a una que no enseña avisos. */
    enter: (screen?: string) => {
      if (screen === here) return;
      here = screen;
      home ??= screen;
      if (home !== screen && !isBusy()) set({ current: undefined });
    },
  };
}

export type ActionNotice = ReturnType<typeof createActionNotice>;
