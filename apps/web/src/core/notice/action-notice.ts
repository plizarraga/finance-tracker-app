import { ApiError, errorMessage, isUnresolved } from "../http/client.ts";

/** Lo que se hace con un toque y se cuenta en un aviso. */
export type ActionTask<Result = unknown> = {
  /** Qué se tocó: dos toques seguidos con la misma llave son uno. */
  key: string;
  running: string;
  /** Una función si depende de cómo terminó `run`. */
  done: string | ((result: Result) => string);
  /** Al terminar: si no hubo nada que hacer, qué se dice en vez de `done`. Entonces no se deshace. */
  unchanged?: () => string | undefined;
  /** Lo primero que se dice si no se pudo: «No se guardó.» */
  failed: string;
  /** Repetirla debe pedir exactamente lo mismo: así reintentar no duplica. */
  run: () => Promise<Result>;
  undo: () => Promise<unknown>;
  /** Se toca justo antes de cambiar de pantalla, y el aviso se ve en la que sigue. */
  showOnNext?: boolean;
};

type Phase = "running" | "done" | "failed" | "undoing";
type Shown = { phase: Phase; message: string; canRetry: boolean; canUndo: boolean };
/** Una acción de la que todavía hay algo que decir. */
type Entry = Shown & {
  task: ActionTask;
  /** La pantalla de su aviso; `undefined` es la siguiente a la que se entre. */
  home: string | undefined;
  /** Qué repite «Reintentar». */
  kind: "run" | "undo";
  wasSeen: boolean;
};
export type NoticeState = {
  current: Shown | undefined;
  /** Hay una acción a medias o recién terminada: lo que se toca no debe moverse de lugar. */
  isHolding: boolean;
};

/** Lo que tarda como mucho el segundo toque de un doble toque. */
export const HOLD_MS = 1_000;

const isBusy = ({ phase }: Entry) => phase === "running" || phase === "undoing";
const isFailed = ({ phase }: Entry) => phase === "failed";

/** La última que se tocó, salvo que haya terminado bien y otra no: un éxito nunca tapa un fallo. */
function pickCurrent(entries: Entry[]): Entry | undefined {
  const last = entries.at(-1);
  return last && isBusy(last) ? last : (entries.findLast(isFailed) ?? last);
}

/**
 * Lo que se hace de un toque y su aviso. Acciones distintas van a la vez; la misma, no. El aviso no se va por
 * tiempo: se va al deshacer, al empezar otra acción o al salir de la pantalla.
 */
export function createActionNotice() {
  let state: NoticeState = { current: undefined, isHolding: false };
  /** En el orden en que se tocaron. */
  let entries: Entry[] = [];
  /** La pantalla a la vista; `undefined` si es una que no enseña avisos. */
  let here: string | undefined;
  /** Las que terminaron hace unos momentos: el segundo toque puede llegar después de la respuesta. */
  const settled = new Map<string, ReturnType<typeof setTimeout>>();
  /** «Deshacer» sale donde estaba otro botón: hasta entonces, tocarlo es el segundo toque de aquel. */
  let undoFrom = 0;
  const listeners = new Set<() => void>();

  function publish() {
    const current = pickCurrent(entries);
    if (current && here !== undefined) current.wasSeen = true;
    state = {
      current: current && { ...current },
      isHolding: settled.size > 0 || entries.some(isBusy),
    };
    listeners.forEach((listener) => listener());
  }

  function hold(key: string) {
    clearTimeout(settled.get(key));
    const release = () => {
      settled.delete(key);
      publish();
    };
    settled.set(key, setTimeout(release, HOLD_MS));
  }

  /** Queda como la última que se tocó, en vez de lo que ya había terminado bien. */
  const putLast = (entry: Entry) => {
    const { key } = entry.task;
    entries = entries.filter((one) => one.task.key !== key && one.phase !== "done");
    entries.push(entry);
  };
  const remove = (entry: Entry) => {
    entries = entries.filter((one) => one !== entry);
  };

  async function perform(
    task: ActionTask,
    { kind, home, wasRetry }: Pick<Entry, "kind" | "home"> & { wasRetry: boolean },
  ) {
    const isUndo = kind === "undo";
    const entry: Entry = {
      task,
      kind,
      home,
      phase: isUndo ? "undoing" : "running",
      message: isUndo ? "Deshaciendo…" : task.running,
      canRetry: false,
      canUndo: false,
      wasSeen: false,
    };
    putLast(entry);
    publish();
    try {
      const result = await task[kind]();
      const isGone = isUndo || (entry.home !== undefined && entry.home !== here);
      const later = entries.slice(entries.indexOf(entry) + 1);
      if (isGone || !later.every(isFailed)) remove(entry);
      const unchanged = task.unchanged?.();
      const done = typeof task.done === "string" ? task.done : task.done(result);
      Object.assign(entry, {
        phase: "done",
        message: unchanged ?? done,
        canUndo: unchanged === undefined,
      } satisfies Partial<Entry>);
    } catch (error) {
      const canRetry = isUnresolved(error);
      const what = isUndo ? "No se deshizo." : task.failed;
      const hint = error instanceof ApiError ? "" : " Revisa tu internet.";
      Object.assign(entry, {
        phase: "failed",
        message: canRetry ? what + hint : errorMessage(error),
        canRetry,
        wasSeen: false,
        // Falló donde no se ve: que se diga en la siguiente que sí lo enseña.
        ...(here === undefined && { home: undefined }),
      } satisfies Partial<Entry>);
    }
    if (wasRetry) undoFrom = Date.now() + HOLD_MS;
    hold(task.key);
    publish();
  }

  return {
    getState: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    /** `false` si esa misma está a medias o fue su segundo toque. */
    start: <Result>(started: ActionTask<Result>): boolean => {
      // Aquí se guardan todas juntas; a cada `done` solo le llega lo de su propio `run`.
      const task = started as ActionTask;
      const isSame = (entry: Entry) => entry.task.key === task.key;
      if (settled.has(task.key) || entries.some((one) => isSame(one) && isBusy(one))) return false;
      void perform(task, {
        kind: "run",
        home: task.showOnNext ? undefined : here,
        wasRetry: false,
      });
      return true;
    },
    retry: () => {
      const current = pickCurrent(entries);
      if (current?.canRetry) void perform(current.task, { ...current, wasRetry: true });
    },
    undo: () => {
      const current = pickCurrent(entries);
      if (current?.canUndo && Date.now() >= undoFrom) {
        void perform(current.task, { ...current, kind: "undo", wasRetry: false });
      }
    },
    dismiss: () => {
      const current = pickCurrent(entries);
      if (!current || isBusy(current)) return;
      remove(current);
      undoFrom = Date.now() + HOLD_MS;
      publish();
    },
    /** Se llama al llegar a cada pantalla; sin nombre, a una que no enseña avisos. */
    enter: (screen?: string) => {
      if (screen === here) return;
      here = screen;
      for (const entry of entries) {
        // Un fallo que quedó detrás de otro aviso todavía no se dijo.
        if (isFailed(entry) && !entry.wasSeen) entry.home = undefined;
        entry.home ??= screen;
        if (entry.home !== screen && !isBusy(entry)) remove(entry);
      }
      publish();
    },
  };
}

export type ActionNotice = ReturnType<typeof createActionNotice>;
