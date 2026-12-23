import type { QueryClient } from "@tanstack/react-query";
import { createOrEdit } from "@/shared/utils/create-or-edit";
import { isUnresolved } from "./client.ts";

/** Las altas de las que no se sabe si llegaron: su contenido y el `id` con el que se mandaron. */
export const UNSAVED_KEY = ["unsaved"];

const readUnsaved = (queryClient: QueryClient) =>
  queryClient.getQueryData<Record<string, string>>(UNSAVED_KEY) ?? {};

/**
 * El `id` de un alta. Si una igual quedó sin respuesta es la misma, aunque se haya salido de la pantalla:
 * volver a mandarla no la duplica.
 */
export const reserveId = (
  queryClient: QueryClient,
  content: object,
  id: string = crypto.randomUUID(),
): string => readUnsaved(queryClient)[JSON.stringify(content)] ?? id;

/** Lo mismo que `createOrEdit` y además recuerda, entre pantallas, las altas que quedaron sin respuesta. */
export async function createOnce<Content extends object>(
  queryClient: QueryClient,
  id: string,
  content: Content,
  api: {
    create: (content: Content & { id: string }) => Promise<unknown>;
    replace: (id: string, content: Content) => Promise<unknown>;
  },
): Promise<void> {
  const others = Object.entries(readUnsaved(queryClient)).filter(([, other]) => other !== id);
  const setUnsaved = (entries: [string, string][]) =>
    queryClient.setQueryData(UNSAVED_KEY, Object.fromEntries(entries));

  setUnsaved([...others, [JSON.stringify(content), id]]);
  try {
    await createOrEdit(
      () => api.create({ id, ...content }),
      () => api.replace(id, content),
    );
    setUnsaved(others);
  } catch (error) {
    if (!isUnresolved(error)) setUnsaved(others);
    throw error;
  }
}
