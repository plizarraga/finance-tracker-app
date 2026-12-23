import { type InfiniteData, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Movement, MovementPage as Page } from "contract";
import { useLocation, useParams } from "react-router";
import { accountsQuery } from "@/features/accounts/api/accounts.queries";
import { categoriesQuery } from "@/features/categories/api/categories.queries";
import { BackButton } from "@/shared/components/BackButton";
import { EmptyState } from "@/shared/components/EmptyState";
import { FormSkeleton } from "@/shared/components/FormSkeleton";
import { LoadError } from "@/shared/components/LoadError";
import { Screen } from "@/shared/components/Screen";
import { useToday } from "@/shared/hooks/useToday";
import { combineQueries } from "@/shared/utils/combine-queries";
import { type MovementLinkState, MOVEMENTS_PATH } from "../movement-paths.ts";
import { describeMovement, namesOf } from "../utils/describe-movement.ts";
import { MovementDetails } from "./components/MovementDetails.tsx";
import { MovementForm } from "./components/MovementForm.tsx";
import { readOnlyReason } from "./read-only.ts";

/** Un movimiento, para corregirlo o borrarlo. */
export function MovementPage() {
  const movement = useOpenedMovement();
  const today = useToday();
  // Las completas, no solo los nombres: hace falta saber cuándo empieza cada cuenta.
  const accounts = useQuery(accountsQuery);
  const categories = useQuery(categoriesQuery);
  const { error, ...retry } = combineQueries([accounts, categories]);
  const names = accounts.data && categories.data && namesOf(accounts.data, categories.data);

  function content() {
    if (!movement) {
      return (
        <EmptyState title="No se encontró este movimiento">
          Vuelve a Movimientos para abrirlo desde ahí.
        </EmptyState>
      );
    }
    if (error) return <LoadError error={error} {...retry} />;
    if (!accounts.data || !categories.data || !names) {
      return <FormSkeleton label="Cargando el movimiento" rows={6} />;
    }
    const reason = readOnlyReason(movement, accounts.data, today);
    if (reason) return <MovementDetails {...{ movement, names, reason, today }} />;
    return (
      <MovementForm
        key={movement.id}
        movement={movement}
        title={describeMovement(movement, names).title}
        accounts={accounts.data}
        categories={categories.data}
      />
    );
  }

  return (
    <Screen
      title={(movement && names && describeMovement(movement, names).title) || "Movimiento"}
      back={<BackButton fallback={MOVEMENTS_PATH} />}
    >
      {content()}
    </Screen>
  );
}

/** El que trae el enlace o, si se editó después, el de las listas ya cargadas. */
function useOpenedMovement(): Movement | undefined {
  const { id } = useParams();
  const { movement } = (useLocation().state as MovementLinkState | null) ?? {};
  const queryClient = useQueryClient();
  const loaded = queryClient
    .getQueriesData<InfiniteData<Page>>({ queryKey: ["movements", "pages"] })
    .flatMap(([, data]) => data?.pages.flatMap((page) => page.movements) ?? []);
  return [...loaded, movement]
    .filter((one) => one !== undefined && one.id === id)
    .reduce(
      (latest, one) => (latest && one && one.updatedAt > latest.updatedAt ? one : (latest ?? one)),
      undefined,
    );
}
