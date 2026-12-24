import {
  type InfiniteData,
  type QueryClient,
  type QueryKey,
  useIsMutating,
} from "@tanstack/react-query";
import type { Movement, MovementInput, MovementPage, NewMovement } from "contract";
import { api, send } from "@/core/http/client";
import { createOnce, reserveAttempt } from "@/core/http/create-once";

/** Lo que cambia con cualquier movimiento o plantilla: las listas, los saldos, los cortes, qué toca después y el cierre. */
const ALL_KEYS: QueryKey[] = [["movements"], ["accounts"], ["templates"], ["cards"], ["closings"]];

const CHANGE_KEY = ["change"];

/** Se actualiza también si falló: no se sabe si llegó, y si la sesión venció así se nota. */
export function thenRefresh<T>(
  queryClient: QueryClient,
  change: Promise<T>,
  keys: QueryKey[] = ALL_KEYS,
): Promise<T> {
  const mutationFn = async () => {
    try {
      return await change;
    } finally {
      for (const queryKey of keys) void queryClient.invalidateQueries({ queryKey });
    }
  };
  // Como mutación se sabe que sigue en camino aunque ya se haya salido de la pantalla que la mandó.
  return queryClient
    .getMutationCache()
    .build(queryClient, { mutationKey: CHANGE_KEY, mutationFn })
    .execute(undefined);
}

/** Hay un cambio sin respuesta: lo que se lea ahora puede no contarlo. */
export const useIsChanging = () => useIsMutating({ mutationKey: CHANGE_KEY }) > 0;

/** Un movimiento por registrar, sin su `id`. */
export type MovementContent = MovementInput & { templateId?: string; templateDueDate?: string };

const putMovement = (id: string, json: MovementInput) =>
  send(api.movements[":id"].$put({ param: { id }, json }));

/** El alta tal cual, sin recordarla ni actualizar las listas. */
export const postMovement = (id: string, content: MovementContent) =>
  send(api.movements.$post({ json: { id, ...content } as NewMovement }));

/** Borrar uno que no existe no es un error. */
export const removeMovement = (id: string) => send(api.movements[":id"].$delete({ param: { id } }));

/** Repetirlo con el mismo `id` y el mismo contenido no lo duplica. */
export const createMovement = (queryClient: QueryClient, id: string, content: MovementContent) =>
  thenRefresh(
    queryClient,
    createOnce(queryClient, id, content, {
      create: () => postMovement(id, content),
      // Editar no cambia de qué plantilla vino.
      replace: (_id, { templateId: _t, templateDueDate: _d, ...input }) => putMovement(id, input),
    }),
  );

/** Un alta con su `id`. */
export type SavedMovement = { id: string; content: MovementContent };

/** Si ya está en la cuenta o quedó en el teléfono, por enviarse. */
export type SaveResult = "sent" | "kept";

/** Por dónde se registra un movimiento nuevo. */
export type MovementWriter = {
  /** Con qué `id` y contenido mandarlo la primera vez. */
  reserve: (saved: SavedMovement) => SavedMovement;
  /** `isOnScreen` dice si lo escrito sigue a la vista: si no se acepta, ahí se corrige. */
  create: (id: string, content: MovementContent, isOnScreen?: () => boolean) => Promise<SaveResult>;
  remove: (id: string) => Promise<unknown>;
};

/** Directo a la API: sin red falla y se dice. */
export const onlineWriter = (queryClient: QueryClient): MovementWriter => ({
  reserve: ({ id, content }) => reserveAttempt(queryClient, content, id),
  create: async (id, content) => {
    await createMovement(queryClient, id, content);
    return "sent";
  },
  remove: (id) => deleteMovement(queryClient, id),
});

/** Cómo termina el aviso de lo que se registró. `note` es lo que además hay que saber. */
export const savedText = (result: SaveResult, note?: string) =>
  `${result === "sent" ? "guardado" : "quedó en el teléfono"}${note ? `. ${note}` : ""}`;

/** Queda en lo ya cargado: abrirlo antes de que se actualice la lista no debe traer lo de antes. */
export const editMovement = (queryClient: QueryClient, id: string, input: MovementInput) =>
  thenRefresh(
    queryClient,
    (async () => {
      const saved = await (await putMovement(id, input)).json();
      queryClient.setQueriesData<InfiniteData<MovementPage>>(
        { queryKey: ["movements", "pages"] },
        (data) =>
          data && {
            ...data,
            pages: data.pages.map((page) => ({
              ...page,
              movements: page.movements.map((one) => (one.id === id ? saved : one)),
            })),
          },
      );
    })(),
  );

export const deleteMovement = (queryClient: QueryClient, id: string) =>
  thenRefresh(queryClient, removeMovement(id));

/** Lo borrado vuelve como estaba, aunque su cuenta o su categoría ya se hayan archivado. */
export const restoreMovement = (queryClient: QueryClient, movement: Movement) => {
  const { id, statementDate } = movement;
  const json = {
    id,
    restore: true,
    ...movementContent(movement),
    ...(statementDate && { statementDate }),
  };
  return thenRefresh(queryClient, send(api.movements.$post({ json: json as NewMovement })));
};

/** Lo que hay que mandar para que vuelva a quedar igual. */
function movementContent(movement: Movement): MovementContent {
  const { templateId, templateDueDate } = movement;
  return {
    ...movementInput(movement),
    ...(templateId && { templateId }),
    ...(templateId && templateDueDate && { templateDueDate }),
  };
}

type Fields = Omit<
  Movement,
  "id" | "source" | "templateId" | "templateDueDate" | "statementDate" | "createdAt" | "updatedAt"
>;

/** El movimiento como lo pide la API: cada tipo, solo con lo suyo. */
export function movementInput(fields: Fields): MovementInput {
  const { type, date, cents, accountId, name, note } = fields;
  const common = { date, cents, accountId, name: name.trim(), note: note.trim() };
  switch (type) {
    case "transfer":
      return { type, toAccountId: fields.toAccountId ?? "", ...common };
    case "adjustment":
      return { type, ...common };
    default:
      return { type, categoryId: fields.categoryId ?? "", ...common };
  }
}
