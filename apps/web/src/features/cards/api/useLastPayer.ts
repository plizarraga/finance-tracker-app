import { useQuery } from "@tanstack/react-query";
import { api, send } from "@/core/http/client";

/** De qué cuenta salió el último pago a la tarjeta. `null` si no hay ninguno. */
export function useLastPayer(cardId: string) {
  return useQuery({
    queryKey: ["movements", "last-payment", cardId],
    queryFn: async () => {
      // El filtro de cuenta también trae lo que salió de la tarjeta.
      const query = { type: "transfer", accountId: cardId, limit: "20" } as const;
      const { movements } = await (await send(api.movements.$get({ query }))).json();
      return movements.find(({ toAccountId }) => toAccountId === cardId)?.accountId ?? null;
    },
    // Regresar a la app no debe cambiar la cuenta que ya se vio.
    refetchOnWindowFocus: false,
  });
}
