import { MOVEMENT_TYPE_LABELS } from "contract";
import { REGISTER_PATH } from "@/core/config/paths";
import { useAccountNames } from "@/features/accounts/api/account-names";
import { useRankedCategories } from "@/features/movements/api/useRankedCategories";
import { useQuery } from "@tanstack/react-query";
import { categoriesQuery } from "@/features/categories/api/categories.queries";
import { useLocation } from "react-router";
import { BackButton } from "@/shared/components/BackButton";
import { FormSkeleton } from "@/shared/components/FormSkeleton";
import { LoadError } from "@/shared/components/LoadError";
import { Screen } from "@/shared/components/Screen";
import { useToday } from "@/shared/hooks/useToday";
import { combineQueries } from "@/shared/utils/combine-queries";
import type { BlankCaptureState } from "../template-paths.ts";
import { CaptureFlow } from "./components/CaptureFlow.tsx";

/** Registra algo que no tiene plantilla. */
export function BlankCapturePage() {
  const { start } = (useLocation().state as BlankCaptureState | null) ?? {};
  const accounts = useAccountNames();
  const categories = useQuery(categoriesQuery);
  // El orden de las categorías se pide desde aquí, para que su hoja abra lista.
  useRankedCategories(useToday());
  const { error, ...retry } = combineQueries([accounts, categories]);

  if (accounts.data && categories.data) {
    return <CaptureFlow start={start} accounts={accounts.data} categories={categories.data} />;
  }
  return (
    <Screen
      title={MOVEMENT_TYPE_LABELS[start?.type ?? "expense"]}
      back={<BackButton fallback={start?.returnTo ?? REGISTER_PATH} />}
    >
      {error ? (
        <LoadError error={error} {...retry} />
      ) : (
        <FormSkeleton label="Cargando cuentas y categorías" rows={3} />
      )}
    </Screen>
  );
}
