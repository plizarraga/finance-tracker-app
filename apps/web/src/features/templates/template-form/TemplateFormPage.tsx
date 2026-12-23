import { useQuery } from "@tanstack/react-query";
import type { Template } from "contract";
import { useLocation, useParams } from "react-router";
import { useAccountNames } from "@/features/accounts/api/account-names";
import { categoriesQuery } from "@/features/categories/api/categories.queries";
import { BackButton } from "@/shared/components/BackButton";
import { EmptyState } from "@/shared/components/EmptyState";
import { FormSkeleton } from "@/shared/components/FormSkeleton";
import { LoadError } from "@/shared/components/LoadError";
import { Screen } from "@/shared/components/Screen";
import { combineQueries } from "@/shared/utils/combine-queries";
import { templatesQuery } from "../api/templates.queries.ts";
import { type NewTemplateState, TEMPLATES_PATH } from "../template-paths.ts";
import { TemplateForm } from "./components/TemplateForm.tsx";

/** Crea una plantilla o, con `id` en la dirección, la edita. */
export function TemplateFormPage() {
  const { id } = useParams();
  const { draft } = (useLocation().state as NewTemplateState | null) ?? {};
  const templates = useQuery({ ...templatesQuery, enabled: id !== undefined });
  const accounts = useAccountNames();
  const categories = useQuery(categoriesQuery);
  const { error, ...retry } = combineQueries([accounts, categories, ...(id ? [templates] : [])]);
  const template = id ? templates.data?.find((one) => one.id === id) : undefined;

  function content() {
    if (id && !template && templates.data && !templates.isFetching && !error) {
      return (
        <EmptyState title="Esta plantilla ya no existe">
          Vuelve a la lista para elegir otra.
        </EmptyState>
      );
    }
    if (error) return <LoadError error={error} {...retry} />;
    if (!accounts.data || !categories.data || (id && !template)) {
      return <FormSkeleton label="Cargando la plantilla" rows={7} />;
    }
    const lists = { accounts: accounts.data, categories: categories.data };
    return (
      <TemplateForm
        key={id}
        template={template}
        draft={draft && withoutArchived(draft, lists)}
        {...lists}
      />
    );
  }

  return (
    <Screen
      title={id ? (template?.name ?? "Plantilla") : "Nueva plantilla"}
      back={<BackButton fallback={TEMPLATES_PATH} />}
    >
      {content()}
    </Screen>
  );
}

type Archivable = { id: string; archived: boolean };

/** Una plantilla nueva no puede empezar con algo archivado: hay que elegir otro. */
function withoutArchived(
  draft: Partial<Template>,
  lists: { accounts: Archivable[]; categories: Archivable[] },
): Partial<Template> {
  const active = (list: Archivable[], id: string | null | undefined) =>
    list.some((one) => one.id === id && !one.archived) ? (id ?? "") : "";
  return {
    ...draft,
    accountId: active(lists.accounts, draft.accountId),
    toAccountId: active(lists.accounts, draft.toAccountId),
    categoryId: active(lists.categories, draft.categoryId),
  };
}
