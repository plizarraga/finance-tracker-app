import { useQuery } from "@tanstack/react-query";
import { useParams, useSearchParams } from "react-router";
import { CATALOG_PATH } from "@/features/settings/settings-path";
import { BackButton } from "@/shared/components/BackButton";
import { EmptyState } from "@/shared/components/EmptyState";
import { FormSkeleton } from "@/shared/components/FormSkeleton";
import { LoadError } from "@/shared/components/LoadError";
import { Screen } from "@/shared/components/Screen";
import { combineQueries } from "@/shared/utils/combine-queries";
import { categoriesQuery } from "../api/categories.queries.ts";
import { KIND_LABELS } from "../category-kinds.ts";
import { CategoryForm } from "./components/CategoryForm.tsx";

/** Crea una categoría del tipo que dice la dirección o, con `id`, la edita. */
export function CategoryFormPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const kind = params.get("kind") === "income" ? "income" : "expense";
  const query = useQuery({ ...categoriesQuery, enabled: id !== undefined });
  const { error, ...retry } = combineQueries([query]);
  const category = query.data?.find((one) => one.id === id);

  function content() {
    if (!id) return <CategoryForm kind={kind} />;
    if (category) return <CategoryForm key={id} kind={category.kind} category={category} />;
    if (error) return <LoadError error={error} {...retry} />;
    if (!query.data) return <FormSkeleton label="Cargando la categoría" rows={2} />;
    return (
      <EmptyState title="Esta categoría no existe">Vuelve a la lista para elegir otra.</EmptyState>
    );
  }

  return (
    <Screen
      title={id ? (category?.name ?? "Categoría") : `Nueva ${KIND_LABELS[kind].toLowerCase()}`}
      back={<BackButton fallback={CATALOG_PATH} />}
    >
      {content()}
    </Screen>
  );
}
