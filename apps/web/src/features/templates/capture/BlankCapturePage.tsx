import { MOVEMENT_TYPE_LABELS } from "contract";
import { REGISTER_PATH } from "@/core/config/paths";
import { useAccountNames } from "@/features/accounts/api/account-names";
import { useRankedCategories } from "@/features/movements/api/useRankedCategories";
import { useQuery } from "@tanstack/react-query";
import { categoriesQuery } from "@/features/categories/api/categories.queries";
import { useState } from "react";
import { useLocation } from "react-router";
import { BackButton } from "@/shared/components/BackButton";
import { EmptyState } from "@/shared/components/EmptyState";
import { FormSkeleton } from "@/shared/components/FormSkeleton";
import { LoadError } from "@/shared/components/LoadError";
import { Screen } from "@/shared/components/Screen";
import { useIsDesktop } from "@/shared/hooks/useMediaQuery";
import { useToday } from "@/shared/hooks/useToday";
import { combineQueries } from "@/shared/utils/combine-queries";
import { useOutbox } from "../outbox/useOutbox.ts";
import type { BlankCaptureState } from "../template-paths.ts";
import { blankTitle } from "./blank-title.ts";
import { CaptureFlow } from "./components/CaptureFlow.tsx";

/** Registra algo que no tiene plantilla, o corrige uno que no se pudo enviar. */
export function BlankCapturePage() {
  const { start, correct } = (useLocation().state as BlankCaptureState | null) ?? {};
  // El de ese momento: al guardar la corrección deja de estar por enviarse y la pantalla sigue aquí.
  const { queue } = useOutbox();
  const [corrected] = useState(() => queue.find(({ id }) => id === correct));
  const accounts = useAccountNames();
  const categories = useQuery(categoriesQuery);
  const isDesktop = useIsDesktop();
  // El orden de las categorías se pide desde aquí, para que su hoja abra lista.
  useRankedCategories(useToday());
  const { error, ...retry } = combineQueries([accounts, categories]);

  if (correct && !corrected) {
    return (
      <Screen title="Corregir" back={<BackButton fallback={REGISTER_PATH} />}>
        <EmptyState title="Este ya no está por enviarse">
          Si se envió, está en Movimientos.
        </EmptyState>
      </Screen>
    );
  }
  if (accounts.data && categories.data) {
    return (
      <CaptureFlow
        start={start}
        corrected={corrected}
        accounts={accounts.data}
        categories={categories.data}
      />
    );
  }
  return (
    <Screen
      title={
        isDesktop
          ? blankTitle(corrected !== undefined)
          : MOVEMENT_TYPE_LABELS[corrected?.content.type ?? start?.type ?? "expense"]
      }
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
