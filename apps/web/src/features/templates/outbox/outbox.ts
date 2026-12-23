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
  disown,
  findQueued,
  isOutboxKey,
  isOwnerless,
  patchQueued,
  type QueuedMovement,
  readOwner,
  readQueue,
  removeQueued,
  statusOf,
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
  /** No se sabe de quién es: se borra cuando alguien inicie sesión. */
  isOwnerless: boolean;
};

const isSendable = ({ rejection }: QueuedMovement) => !rejection;

/**
 * Las fechas de una plantilla llegan en orden: si entra antes la segunda, la plantilla ya no avanza. También se
 * espera a una rechazada, porque al corregirla cumple su fecha; no, si esa fecha ya estaba registrada.
 */
function isTurnOf({ id, undone, content }: QueuedMovement, queue: QueuedMovement[]): boolean {
  const { templateId, templateDueDate } = content;
  if (undone || !templateDueDate) return true;
  const earlier = queue.slice(
    0,
    queue.findIndex((one) => one.id === id),
  );
  return !earlier.some(
    (one) =>
      one.content.templateId === templateId &&
      one.content.templateDueDate &&
      statusOf(one) !== "notUndone" &&
      one.rejection?.code !== "template_already_recorded",
  );
}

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
  const sending = new Map<string, Promise<void>>();
  /** De quién es lo que falta por enviar, ya confirmado en esta pestaña. */
  let owner: { email: string; hash: string } | undefined;
  /** Se pidió la sesión: quien entre puede ser otra persona. */
  let isSignedOut = false;
  /** Alguien entró y falta comprobar si es suya: mientras, no se enseña. */
  let isEntering = false;
  let running: Promise<void> | undefined;
  let isAskedAgain = false;
  let isStarted = false;
  let failures = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const read = () => {
    const all = readQueue();
    return {
      queue: isEntering
        ? []
        : all.filter((one) => !starting.has(one.id) && statusOf(one) !== "undoing"),
      isUndoing: all.some((one) => statusOf(one) === "undoing"),
      isOwnerless: isOwnerless(),
    };
  };
  let state: OutboxState = { ...read(), isOffline: !navigator.onLine, isAllSent: false };

  /** Lo que ya se puede mandar, en orden. */
  function pending() {
    const all = readQueue();
    return all.filter((one) => isSendable(one) && !sending.has(one.id) && isTurnOf(one, all));
  }

  function publish(changes: Partial<OutboxState> = {}) {
    state = { ...state, ...changes, ...read() };
    listeners.forEach((listener) => listener());
  }

  const setOffline = (isOffline: boolean) => {
    if (state.isOffline !== isOffline) publish({ isOffline });
  };

  /**
   * Lo que falta es de quien lo registró: si entra otra persona, se borra. Si no se sabe de quién es, es de la
   * sesión que ya estaba abierta, nunca de quien la inicia.
   */
  async function claim({ email }: SessionUser) {
    if (owner?.email === email) return;
    if (isSignedOut) {
      if (isOwnerless()) clearQueue();
      isEntering = true;
      publish();
    }
    const hash = await digest(email);
    const previous = readOwner();
    if (previous !== null && previous !== hash) clearQueue();
    writeOwner(hash);
    owner = { email, hash };
    isSignedOut = false;
    isEntering = false;
    publish();
  }

  /** Ya no hay sesión: puede entrar cualquiera. */
  function release() {
    if (isSignedOut) return;
    if (isOwnerless() && readQueue().length > 0) {
      if (owner) writeOwner(owner.hash);
      else disown();
    }
    owner = undefined;
    isSignedOut = true;
    clearTimeout(timer);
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
    const delivery = withLock(id, () => deliver(id));
    sending.set(id, delivery);
    try {
      await delivery;
      setOffline(false);
      return true;
    } catch (error) {
      setOffline(!(error instanceof ApiError));
      return error instanceof ApiError && error.status !== 401;
    } finally {
      sending.delete(id);
    }
  }

  /** Una vuelta a lo que falta, en orden: una plantilla registrada dos veces cumple primero su primera fecha. */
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
    if (pending().length === 0 || !isStarted || isSignedOut) return;
    timer = setTimeout(() => void flush(), Math.min(FIRST_RETRY_MS * 2 ** failures, MAX_RETRY_MS));
    failures += 1;
  }

  /** El que se acaba de registrar va directo si nadie espera antes que él: uno lento no detiene al siguiente. */
  function sendNew(id: string): Promise<void> {
    const ready = pending();
    const isFirst = ready.length === 1 && ready[0]?.id === id;
    if (!owner || !isFirst) return flush();
    return thenRefresh(
      queryClient,
      attempt(id).then(() => {
        // Al salir este puede haberle tocado a la siguiente fecha de su plantilla.
        if (findQueued(id)) retryLater();
        else void flush();
      }),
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
     * lo rechazó enseguida. Con el `id` de uno que sigue por enviarse, lo corrige.
     */
    register: async (
      id: string,
      content: MovementContent,
      isOnScreen: () => boolean = () => false,
    ): Promise<SaveResult> => {
      const previous = findQueued(id);
      const order = previous?.order ?? (readQueue().at(-1)?.order ?? 0) + 1;
      if (!writeQueued({ id, content, order, attempted: false, undone: false })) {
        // No se pudo guardar aquí: no se puede prometer que se enviará después.
        await createMovement(queryClient, id, content);
        removeQueued(id);
        publish();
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
      // Lo que sigue escrito en la pantalla se corrige ahí. Lo demás solo está aquí: se queda con su motivo.
      if (queued?.rejection && !previous && isOnScreen()) removeQueued(id);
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

    /**
     * Uno que ya se ve en Movimientos llegó: deja de estar por enviarse, para que no se cree otra vez al
     * borrarlo. Si va en camino, se espera a que termine.
     */
    settle: async (id: string) => {
      if (!findQueued(id)) return;
      await sending.get(id)?.catch(() => undefined);
      await withLock(id, async () => removeQueued(id));
      publish();
      void flush();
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
        else release();
      });
      isStarted = true;
      publish();
      // Si al abrir no hay respuesta, nada más avisa que ya se puede.
      retryLater();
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

/** Lo que falta por enviar en esta app. Va con su `QueryClient`, como lo demás que vive fuera de las pantallas. */
export function outboxOf(queryClient: QueryClient): Outbox {
  const outbox = outboxes.get(queryClient) ?? createOutbox(queryClient);
  outboxes.set(queryClient, outbox);
  return outbox;
}

/** Lo que se registra desde Registrar: con red o sin ella. */
export const outboxWriter = (queryClient: QueryClient): MovementWriter => ({
  reserve: (saved) => saved,
  create: (id, content, isOnScreen) => outboxOf(queryClient).register(id, content, isOnScreen),
  remove: async (id) => outboxOf(queryClient).discard(id) || deleteMovement(queryClient, id),
});

/** Borra uno que se ve en Movimientos, aunque este teléfono todavía lo tenga por enviar. */
export async function deleteArrived(queryClient: QueryClient, id: string): Promise<void> {
  await outboxOf(queryClient).settle(id);
  await deleteMovement(queryClient, id);
}
