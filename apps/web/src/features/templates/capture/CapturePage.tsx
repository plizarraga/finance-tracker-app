import { useQuery } from "@tanstack/react-query";
import { useParams } from "react-router";
import { REGISTER_PATH } from "@/core/config/paths";
import { useAccountNames } from "@/features/accounts/api/account-names";
import { categoriesQuery } from "@/features/categories/api/categories.queries";
import { BackButton } from "@/shared/components/BackButton";
import { EmptyState } from "@/shared/components/EmptyState";
import { FormSkeleton } from "@/shared/components/FormSkeleton";
import { LoadError } from "@/shared/components/LoadError";
import { Screen } from "@/shared/components/Screen";
import { combineQueries } from "@/shared/utils/combine-queries";
import { templatesQuery } from "../api/templates.queries.ts";
import { CaptureFlow } from "./components/CaptureFlow.tsx";

/** Registra con una plantilla eligiendo el monto, la cuenta, la fecha o el nombre de esta vez. */
export function CapturePage() {
  const { id } = useParams();
  const templates = useQuery(templatesQuery);
  const accounts = useAccountNames();
  const categories = useQuery(categoriesQuery);
  const { error, ...retry } = combineQueries([templates, accounts, categories]);
  const template = templates.data?.find((one) => one.id === id);

  if (template && accounts.data && categories.data) {
    return (
      <CaptureFlow
        key={id}
        template={template}
        accounts={accounts.data}
        categories={categories.data}
      />
    );
  }
  return (
    <Screen title={template?.name ?? "Registrar"} back={<BackButton fallback={REGISTER_PATH} />}>
      {templates.data && !template && !templates.isFetching && !error ? (
        <EmptyState title="Esta plantilla ya no existe">
          Vuelve a Registrar para elegir otra.
        </EmptyState>
      ) : error ? (
        <LoadError error={error} {...retry} />
      ) : (
        <FormSkeleton label="Cargando la plantilla" rows={3} />
      )}
    </Screen>
  );
}
