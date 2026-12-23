import { isCancelledError, type QueryClient } from "@tanstack/react-query";
import type { SessionUser } from "contract";
import { ApiError, isRejection } from "@/core/http/client";
import { sessionQuery } from "@/features/auth/api/session.queries";
import {
  createMovement,
  deleteMovement,
  type MovementContent,
  type MovementWriter,
  postMovement,
  removeMovement,
  type SaveResult,
  thenRefresh,
} from "@/features/movements/api/movement-writes";
import { templatesQuery } from "../api/templates.queries.ts";
import { advanceDueDate } from "./advance-due-date.ts";
import {
  clearQueue,
  findQueued,
  isOutboxKey,
  patchQueued,
  type QueuedMovement,
  readOwner,
  readQueue,
  removeQueued,
  writeOwner,
  writeQueued,
} from "./outbox-storage.ts";

/** Lo que se espera la respuesta antes de decir que quedó en el teléfono. El envío sigue. */
const ANSWER_MS = 4_000;
/** Cada fallo seguido espera el doble que el anterior, hasta el tope. */
const FIRST_RETRY_MS = 15_000;
const MAX_RETRY_MS = 5 * 60_000;

export type OutboxState = {
  /** Lo que la persona ve por enviar, con lo que el servidor no aceptó. */
  queue: QueuedMovement[];
  /** La última petición no tuvo respuesta. `navigator.onLine` puede decir que hay red y no haberla. */
  isOffline: boolean;
  /** Se acaba de enviar lo último que esperaba. */
  isAllSent: boolean;
  /** Se deshizo algo que pudo haber llegado y falta borrarlo. */
  isUndoing: boolean;
};

const isSendable = ({ rejection }: QueuedMovement) => !rejection;

async function digest(text: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Cada uno, una pestaña a la vez. Sin candados (iOS viejo) basta con el `id`: repetirlo no lo duplica. */
const withLock = (id: string, send: () => Promise<void>): Promise<void> =>
  navigator.locks ? navigator.locks.request(`outbox:${id}`, send) : send();

/**
 * Lo registrado desde Registrar pasa por aquí: primero se guarda en el teléfono y luego se manda, siempre con el
 * mismo `id` y el mismo contenido, hasta que el servidor conteste. Ver ADR 0011.
 */
function createOutbox(queryClient: QueryClient) {
  const listeners = new Set<() => void>();
  /** Se acaban de registrar y aún se espera su primera respuesta: quien los registró lo está contando. */
  const starting = new Set<string>();
  /** En camino desde esta pestaña. */
  const sending = new Set<string>();
  /** De quién es la cola, ya confirmado en esta pestaña. */
  let owner: { email: string; hash: string } | undefined;
  let running: Promise<void> | undefined;
  let isAskedAgain = false;
  let isStarted = false;
  let failures = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const read = () => {
    const all = readQueue();
    return {
      queue: all.filter(
        ({ id, undone, rejection }) => !starting.has(id) && (!undone || rejection !== undefined),
      ),
      isUndoing: all.some(({ undone, rejection }) => undone && !rejection),
    };
  };
  let state: OutboxState = { ...read(), isOffline: !navigator.onLine, isAllSent: false };

  const pending = () => readQueue().filter((one) => isSendable(one) && !sending.has(one.id));

  function publish(changes: Partial<OutboxState> = {}) {
    state = { ...state, ...changes, ...read() };
    listeners.forEach((listener) => listener());
  }

  const setOffline = (isOffline: boolean) => {
    if (state.isOffline !== isOffline) publish({ isOffline });
  };

  /** La cola es de quien la registró: si entra otra persona, se borra. */
  async function claim({ email }: SessionUser) {
    if (owner?.email === email) return;
    const hash = await digest(email);
    const previous = readOwner();
    if (previous !== null && previous !== hash) clearQueue();
    writeOwner(hash);
    owner = { email, hash };
    publish();
  }

  /** Manda uno hasta saber qué pasó con él. Lanza si no hubo respuesta que lo diga. */
  async function deliver(id: string) {
    for (;;) {
      const queued = findQueued(id);
      // Otra pestaña ya lo mandó o lo quitó.
      if (!queued || !isSendable(queued)) return publish();
      patchQueued(id, { attempted: true });
      try {
        await (queued.undone ? removeMovement(id) : postMovement(id, queued.content));
      } catch (error) {
        if (!isRejection(error)) throw error;
        // Ya había llegado, y después se editó: queda como está.
        const hadArrived = !queued.undone && error.code === "id_already_used";
        if (!hadArrived && (queued.undone || !findQueued(id)?.undone)) {
          patchQueued(id, { rejection: { code: error.code, message: error.message } });
          return publish();
        }
      }
      failures = 0;
      if (queued.undone) {
        removeQueued(id);
        return publish();
      }
      // Se deshizo mientras se mandaba: la siguiente vuelta lo borra.
      if (findQueued(id)?.undone) continue;
      // La fecha avanza antes de quitarlo: si no, la plantilla volvería a tocar hasta recargar la lista.
      queryClient.setQueryData(templatesQuery.queryKey, (templates) =>
        templates?.map((template) => advanceDueDate(template, [queued])),
      );
      removeQueued(id);
      const isLast = !starting.has(id) && readQueue().length === 0;
      return publish(isLast ? { isAllSent: true } : {});
    }
  }

  /** `false` si no tiene caso seguir con los demás: no hay respuesta o no hay sesión. */
  async function attempt(id: string): Promise<boolean> {
    sending.add(id);
    try {
      await withLock(id, () => deliver(id));
      setOffline(false);
      return true;
    } catch (error) {
      setOffline(!(error instanceof ApiError));
      return error instanceof ApiError && error.status !== 401;
    } finally {
      sending.delete(id);
    }
  }

  /** Una vuelta a la cola, en orden: una plantilla registrada dos veces cumple primero su primera fecha. */
  async function sendAll() {
    const tried = new Set<string>();
    for (;;) {
      const next = pending().find(({ id }) => !tried.has(id));
      if (!next) return;
      tried.add(next.id);
      if (!(await attempt(next.id))) return;
    }
  }

  async function run() {
    try {
      const user = queryClient.getQueryData(sessionQuery.queryKey);
      // Con la sesión sin confirmar no se manda: puede haber entrado otra persona.
      const confirmed = user === undefined ? await queryClient.fetchQuery(sessionQuery) : user;
      if (!confirmed) return;
      await claim(confirmed);
      do {
        isAskedAgain = false;
        await thenRefresh(queryClient, sendAll());
      } while (isAskedAgain && pending().length > 0);
    } catch (error) {
      setOffline(!(error instanceof ApiError));
    }
  }

  /** Manda lo que falte. Si ya se está mandando, se da otra vuelta al terminar. */
  function flush(): Promise<void> {
    if (running) {
      isAskedAgain = true;
      return running;
    }
    if (pending().length === 0) return Promise.resolve();
    running = run().finally(() => {
      running = undefined;
      retryLater();
    });
    return running;
  }

  function retryLater() {
    clearTimeout(timer);
    if (pending().length === 0 || !isStarted) return;
    timer = setTimeout(() => void flush(), Math.min(FIRST_RETRY_MS * 2 ** failures, MAX_RETRY_MS));
    failures += 1;
  }

  /** El que se acaba de registrar va directo si nadie espera antes que él: uno lento no detiene al siguiente. */
  function sendNew(id: string): Promise<void> {
    const isFirst = pending().every((one) => one.id === id);
    if (!owner || !isFirst) return flush();
    return thenRefresh(
      queryClient,
      attempt(id).then(() => retryLater()),
    );
  }

  /** Volvió la red o la persona volvió a la app: se intenta ya, sin esperar el turno. */
  function flushNow() {
    failures = 0;
    void flush();
  }

  return {
    getState: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },

    /**
     * Guarda en el teléfono y manda. Dice si ya está en la cuenta o si quedó por enviarse; lanza si el servidor
     * lo rechazó enseguida. Con un `id` que ya está en la cola, lo corrige.
     */
    register: async (id: string, content: MovementContent): Promise<SaveResult> => {
      const previous = findQueued(id);
      const order = previous?.order ?? (readQueue().at(-1)?.order ?? 0) + 1;
      if (!writeQueued({ id, content, order })) {
        // No se pudo guardar aquí: no se puede prometer que se enviará después.
        await createMovement(queryClient, id, content);
        return "sent";
      }
      if (owner && readOwner() === null) writeOwner(owner.hash);
      starting.add(id);
      publish({ isAllSent: false });
      let wait: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([
        sendNew(id),
        new Promise((resolve) => (wait = setTimeout(resolve, ANSWER_MS))),
      ]);
      clearTimeout(wait);
      starting.delete(id);
      const queued = findQueued(id);
      // Lo que se acaba de escribir sigue en la pantalla; lo que se corrige no debe perderse al salir de ella.
      if (queued?.rejection && !previous) removeQueued(id);
      publish();
      if (queued?.rejection) throw new ApiError(409, { error: queued.rejection });
      return queued ? "kept" : "sent";
    },

    /** Quita uno que no se ha mandado, o deja dicho que hay que borrarlo si llegó. `false` si ya no está aquí. */
    discard: (id: string): boolean => {
      const queued = findQueued(id);
      if (!queued) return false;
      if (queued.rejection || !queued.attempted) removeQueued(id);
      else patchQueued(id, { undone: true });
      publish({ isAllSent: false });
      void flush();
      return true;
    },

    /** «Ya se envió todo.» se dice una vez. */
    dismissSent: () => {
      if (state.isAllSent) publish({ isAllSent: false });
    },

    /** Se cerró sesión a propósito, ya avisando que esto se pierde. */
    forget: () => {
      clearQueue();
      owner = undefined;
      publish({ isAllSent: false });
    },

    /** Mientras la app esté abierta: al abrirla, al volver a ella y al volver la red. */
    start: () => {
      const onOnline = () => {
        flushNow();
        // Sin nada que mandar también hay que saber si de verdad volvió.
        if (state.isOffline) void queryClient.invalidateQueries({ queryKey: ["session"] });
      };
      const onOffline = () => setOffline(true);
      const onVisible = () => document.visibilityState === "visible" && flushNow();
      const onStorage = ({ key }: StorageEvent) => isOutboxKey(key) && publish();
      window.addEventListener("online", onOnline);
      window.addEventListener("offline", onOffline);
      window.addEventListener("storage", onStorage);
      document.addEventListener("visibilitychange", onVisible);
      const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
        if (event.type !== "updated") return;
        const { action, query } = event;
        if (action.type === "error" && !isCancelledError(action.error)) {
          setOffline(!(action.error instanceof ApiError));
        }
        if (action.type !== "success") return;
        // Al cortarse la red todavía puede llegar algo que ya venía en camino.
        if (!action.manual && navigator.onLine) setOffline(false);
        if ((query.queryKey as unknown[])[0] !== "session") return;
        const user = queryClient.getQueryData(sessionQuery.queryKey);
        if (user) void claim(user).then(flushNow);
        else {
          owner = undefined;
          clearTimeout(timer);
        }
      });
      isStarted = true;
      publish();
      return () => {
        isStarted = false;
        window.removeEventListener("online", onOnline);
        window.removeEventListener("offline", onOffline);
        window.removeEventListener("storage", onStorage);
        document.removeEventListener("visibilitychange", onVisible);
        unsubscribe();
        clearTimeout(timer);
      };
    },
  };
}

export type Outbox = ReturnType<typeof createOutbox>;

const outboxes = new WeakMap<QueryClient, Outbox>();

/** La cola de esta app. Va con su `QueryClient`, como lo demás que vive fuera de las pantallas. */
export function outboxOf(queryClient: QueryClient): Outbox {
  const outbox = outboxes.get(queryClient) ?? createOutbox(queryClient);
  outboxes.set(queryClient, outbox);
  return outbox;
}

/** Lo que se registra desde Registrar: con red o sin ella. */
export const outboxWriter = (queryClient: QueryClient): MovementWriter => ({
  reserve: (saved) => saved,
  create: (id, content) => outboxOf(queryClient).register(id, content),
  remove: async (id) => outboxOf(queryClient).discard(id) || deleteMovement(queryClient, id),
});
