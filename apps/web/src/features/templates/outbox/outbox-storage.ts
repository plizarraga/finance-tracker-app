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
  attempted?: boolean;
  /** Se deshizo después de mandarlo: falta borrarlo, por si llegó. */
  undone?: boolean;
  /** Por qué no lo aceptó el servidor. Ya no se manda solo. */
  rejection?: ApiErrorBody["error"];
};

/*
 * Cada movimiento va en su propia llave: dos pestañas que escriben a la vez no se pisan la lista. El teléfono
 * es la única copia; nada de esto se guarda también en memoria.
 */
const PREFIX = "outbox:";
/** De quién es la cola. Es un resumen del correo, no el correo. */
const OWNER_KEY = "outbox-owner";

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
      .flatMap((key) => parse(localStorage.getItem(key)) ?? []);
  });
  return queue.toSorted((a, b) => a.order - b.order);
}

export const findQueued = (id: string) => readQueue().find((one) => one.id === id);

/** `false` si no cupo o el navegador no deja guardar. */
export function writeQueued(queued: QueuedMovement): boolean {
  let isSaved = false;
  tryStorage(() => {
    localStorage.setItem(PREFIX + queued.id, JSON.stringify(queued));
    isSaved = true;
  });
  return isSaved;
}

/** Cambia algo de uno que siga ahí: si otra pestaña ya lo quitó, no regresa. */
export function patchQueued(id: string, changes: Partial<QueuedMovement>) {
  const queued = findQueued(id);
  if (queued) writeQueued({ ...queued, ...changes });
}

export const removeQueued = (id: string) => tryStorage(() => localStorage.removeItem(PREFIX + id));

export function readOwner(): string | null {
  let owner: string | null = null;
  tryStorage(() => (owner = localStorage.getItem(OWNER_KEY)));
  return owner;
}

export const writeOwner = (owner: string) =>
  tryStorage(() => localStorage.setItem(OWNER_KEY, owner));

export function clearQueue() {
  for (const { id } of readQueue()) removeQueued(id);
  tryStorage(() => localStorage.removeItem(OWNER_KEY));
}
