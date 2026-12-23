import { useQueryClient } from "@tanstack/react-query";
import type { Account } from "contract";
import { api, send } from "@/core/http/client";
import { createOrEdit } from "@/shared/utils/create-or-edit";
import { accountsQuery } from "./accounts.queries.ts";

export type AccountContent = Pick<
  Account,
  "name" | "kind" | "openingCents" | "openingDate" | "earnsYield"
> &
  Partial<Pick<Account, "statementDay">>;

/** Lo que cambia una cuenta. Cada acción termina con la lista de cuentas ya al día. */
export function useAccountActions() {
  const queryClient = useQueryClient();

  async function refresh() {
    // La búsqueda encuentra los movimientos por el nombre de su cuenta. Se piden cuando se vuelvan a ver.
    void queryClient.invalidateQueries({ queryKey: ["movements"] });
    // Los cortes salen de su día y de su apertura.
    void queryClient.invalidateQueries({ queryKey: ["cards"] });
    // Archivarla la saca del cierre, y su apertura mueve el saldo que se compara.
    void queryClient.invalidateQueries({ queryKey: ["closings"] });
    await queryClient.invalidateQueries({ queryKey: accountsQuery.queryKey });
  }

  const patch = (id: string, json: AccountContent) =>
    send(api.accounts[":id"].$patch({ param: { id }, json }));

  return {
    create: async (id: string, content: AccountContent) => {
      await createOrEdit(
        () => send(api.accounts.$post({ json: { id, sortOrder: 0, ...content } })),
        () => patch(id, content),
      );
      await refresh();
    },
    edit: async (id: string, content: AccountContent) => {
      await patch(id, content);
      await refresh();
    },
    setArchived: async (id: string, archived: boolean) => {
      const { archive, restore } = api.accounts[":id"];
      await send((archived ? archive : restore).$post({ param: { id } }));
      await refresh();
    },
  };
}
