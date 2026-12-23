import type { QueryClient } from "@tanstack/react-query";
import { localDate } from "contract";
import { createOrEdit } from "@/shared/utils/create-or-edit";
import { tryStorage } from "@/shared/utils/try-storage";
import { isUnresolved } from "./client.ts";

/*
 * Las altas de las que no se sabe si llegaron, con lo que se mandó. Se guardan también en el teléfono: si se
 * cierra la app, repetir lo mismo ese día no lo duplica.
 */

const UNSAVED_KEY = ["unsaved"];
const STORAGE_KEY = "unsaved";

type Attempt<Content = object> = { id: string; content: Content };
type Unsaved = Attempt & { key: string; day: string };

const today = () => localDate(new Date());

/** Qué se repite. La fecha que cumple no cuenta: si sí llegó, la plantilla ya avanzó a otra. */
const keyOf = (content: object) => JSON.stringify({ ...content, templateDueDate: undefined });

const isUnsaved = (one: Partial<Unsaved> | null): one is Unsaved =>
  typeof one?.key === "string" &&
  typeof one.id === "string" &&
  typeof one.day === "string" &&
  typeof one.content === "object" &&
  one.content !== null;

function restore(): Unsaved[] {
  let list: unknown;
  tryStorage(() => (list = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]")));
  return Array.isArray(list) && list.every(isUnsaved) ? list : [];
}

const readUnsaved = (queryClient: QueryClient) =>
  (queryClient.getQueryData<Unsaved[]>(UNSAVED_KEY) ?? restore()).filter(
    ({ day }) => day === today(),
  );

function writeUnsaved(queryClient: QueryClient, list: Unsaved[]) {
  queryClient.setQueryDefaults(UNSAVED_KEY, { gcTime: Infinity });
  queryClient.setQueryData(UNSAVED_KEY, list);
  tryStorage(() => localStorage.setItem(STORAGE_KEY, JSON.stringify(list)));
}

const withoutId = (queryClient: QueryClient, id: string) =>
  readUnsaved(queryClient).filter((one) => one.id !== id);

/**
 * Con qué `id` y contenido mandar un alta. Si una igual quedó sin respuesta es la misma, aunque se haya salido
 * de la pantalla: se manda otra vez tal como iba.
 */
export function reserveAttempt<Content extends object>(
  queryClient: QueryClient,
  content: Content,
  id: string = crypto.randomUUID(),
): Attempt<Content> {
  const same = readUnsaved(queryClient).find(({ key }) => key === keyOf(content));
  return same ? { id: same.id, content: same.content as Content } : { id, content };
}

/** Lo mismo que `createOrEdit` y además recuerda las altas que quedaron sin respuesta. */
export async function createOnce<Content extends object>(
  queryClient: QueryClient,
  id: string,
  content: Content,
  api: {
    create: (content: Content & { id: string }) => Promise<unknown>;
    replace: (id: string, content: Content) => Promise<unknown>;
  },
): Promise<void> {
  // Antes de mandarla: la app se puede cerrar mientras se espera la respuesta.
  const attempt = { key: keyOf(content), id, content, day: today() };
  writeUnsaved(queryClient, [...withoutId(queryClient, id), attempt]);
  try {
    await createOrEdit(
      () => api.create({ id, ...content }),
      () => api.replace(id, content),
    );
  } catch (error) {
    if (!isUnresolved(error)) writeUnsaved(queryClient, withoutId(queryClient, id));
    throw error;
  }
  writeUnsaved(queryClient, withoutId(queryClient, id));
}

export function forgetUnsaved(queryClient: QueryClient) {
  queryClient.removeQueries({ queryKey: UNSAVED_KEY });
  tryStorage(() => localStorage.removeItem(STORAGE_KEY));
}
