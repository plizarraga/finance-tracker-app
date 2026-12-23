import type { ApiErrorBody } from "contract";
import type { MovementContent } from "@/features/movements/api/movement-writes";
import { tryStorage } from "@/shared/utils/try-storage";

/** Un movimiento registrado en este teléfono que todavía no se sabe si está en la cuenta. */
export type QueuedMovement = {
  id: string;
  content: MovementContent;
  /** En qué orden se registró: así se manda. */
  order: number;
  /** Ya se mandó alguna vez: pudo llegar aunque no hubiera respuesta. */
  attempted: boolean;
  /** Se deshizo después de mandarlo: falta borrarlo, por si llegó. */
  undone: boolean;
  /** Por qué no lo aceptó el servidor. Ya no se manda solo. */
  rejection?: ApiErrorBody["error"];
};

/** `waiting` y `undoing` se mandan solos; los otros dos esperan a la persona. */
export type QueuedStatus = "waiting" | "rejected" | "undoing" | "notUndone";

export function statusOf({ undone, rejection }: QueuedMovement): QueuedStatus {
  if (undone) return rejection ? "notUndone" : "undoing";
  return rejection ? "rejected" : "waiting";
}

/** Los que la persona registró y no están en la cuenta. Uno que no se pudo deshacer sí está. */
export const isUnsent = ({ undone }: QueuedMovement) => !undone;

/*
 * Cada movimiento va en su propia llave: dos pestañas que escriben a la vez no se pisan la lista. El teléfono
 * es la única copia, salvo lo que ya no cupo en él.
 */
const PREFIX = "outbox:";
/** De quién es lo que falta por enviar. Es un resumen del correo, no el correo. */
const OWNER_KEY = "outbox-owner";
/** Se pidió la sesión sin saber de quién era: ya no es de nadie. */
const NOBODY = "nobody";

/** Cambios que no cupieron en el teléfono: valen mientras la app siga abierta. */
const unwritten = new Map<string, QueuedMovement>();

export const isOutboxKey = (key: string | null) => key === null || key.startsWith(PREFIX);

function parse(text: string | null): QueuedMovement | undefined {
  let value: Partial<QueuedMovement> | null = null;
  tryStorage(() => (value = JSON.parse(text ?? "null") as typeof value));
  const { id, content, order } = value ?? ({} as Partial<QueuedMovement>);
  return typeof id === "string" && typeof order === "number" && typeof content?.cents === "number"
    ? (value as unknown as QueuedMovement)
    : undefined;
}

export function readQueue(): QueuedMovement[] {
  let queue: QueuedMovement[] = [];
  tryStorage(() => {
    queue = Object.keys(localStorage)
      .filter((key) => key.startsWith(PREFIX))
      .flatMap(
        (key) => unwritten.get(key.slice(PREFIX.length)) ?? parse(localStorage.getItem(key)) ?? [],
      );
  });
  return queue.toSorted((a, b) => a.order - b.order);
}

export const findQueued = (id: string) => readQueue().find((one) => one.id === id);

/** `false` si no cupo o el navegador no deja guardar. */
export function writeQueued(queued: QueuedMovement): boolean {
  let isSaved = false;
  tryStorage(() => {
    localStorage.setItem(PREFIX + queued.id, JSON.stringify(queued));
    unwritten.delete(queued.id);
    isSaved = true;
  });
  return isSaved;
}

/**
 * Cambia algo de uno que siga ahí: si otra pestaña ya lo quitó, no regresa. `attempted` y `undone` siempre van
 * escritos, para que pasarlos a `true` quepa aunque el teléfono esté lleno.
 */
export function patchQueued(id: string, changes: Partial<QueuedMovement>) {
  const queued = findQueued(id);
  if (!queued) return;
  const changed = { ...queued, ...changes };
  if (!writeQueued(changed)) unwritten.set(id, changed);
}

export function removeQueued(id: string) {
  unwritten.delete(id);
  tryStorage(() => localStorage.removeItem(PREFIX + id));
}

export function readOwner(): string | null {
  let owner: string | null = null;
  tryStorage(() => (owner = localStorage.getItem(OWNER_KEY)));
  return owner;
}

export const writeOwner = (owner: string) =>
  tryStorage(() => localStorage.setItem(OWNER_KEY, owner));

export const disown = () => writeOwner(NOBODY);
export const isOwnerless = () => [null, NOBODY].includes(readOwner());

/** Se borra todo, también lo que no se entiende. */
export function clearQueue() {
  unwritten.clear();
  tryStorage(() => {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(PREFIX) || key === OWNER_KEY) localStorage.removeItem(key);
    }
  });
}
