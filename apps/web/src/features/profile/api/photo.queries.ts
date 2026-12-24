import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PHOTO_TYPE } from "contract";
import { api, send } from "@/core/http/client";
import { sessionQuery } from "@/features/auth/api/session.queries";
import { photoBytes, photoUrl } from "../photo-url.ts";
import { preparePhoto } from "../prepare-photo.ts";

/** La foto de la persona, como dirección `data:`. `null` es que no tiene. */
export const photoQuery = queryOptions({
  queryKey: ["profile-photo"],
  queryFn: async (): Promise<string | null> => {
    const res = await send(api.profile.photo.$get());
    return res.status === 204 ? null : photoUrl(await res.arrayBuffer());
  },
  // Casi nunca cambia, y pesa más que todo lo demás que se pide al volver a la app.
  staleTime: 60 * 60_000,
});

/** `undefined` mientras no se sabe, o si no se pudo saber. */
export function usePhoto(): string | null | undefined {
  // Sin sesión no se pide: el 401 borra lo que hay en memoria, y eso la volvería a pedir sin fin.
  const { data: user } = useQuery({ ...sessionQuery, enabled: false });
  return useQuery({ ...photoQuery, enabled: user !== null }).data;
}

const upload = (photo: string) =>
  send(
    api.profile.photo.$put(
      {},
      { init: { body: photoBytes(photo), headers: { "content-type": PHOTO_TYPE } } },
    ),
  );

/** Pone la imagen elegida, o quita la foto con `null`. */
export function useChangePhoto() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (file: File | null) => {
      const photo = file && (await preparePhoto(file));
      await (photo ? upload(photo) : send(api.profile.photo.$delete()));
      return photo;
    },
    onSuccess: async (photo) => {
      // Una lectura que venía en camino traería la de antes.
      await queryClient.cancelQueries(photoQuery);
      // Si la sesión terminó mientras tanto, ya no es de quien está aquí.
      if (queryClient.getQueryData(sessionQuery.queryKey) === null) return;
      queryClient.setQueryData(photoQuery.queryKey, photo);
    },
    // Sin respuesta no se sabe cómo quedó: se pregunta.
    onError: () => void queryClient.invalidateQueries(photoQuery),
  });
}
