import { useQuery } from "@tanstack/react-query";
import { useParams } from "react-router";
import { CATALOG_PATH } from "@/features/settings/settings-path";
import { BackButton } from "@/shared/components/BackButton";
import { EmptyState } from "@/shared/components/EmptyState";
import { FormSkeleton } from "@/shared/components/FormSkeleton";
import { LoadError } from "@/shared/components/LoadError";
import { Screen } from "@/shared/components/Screen";
import { combineQueries } from "@/shared/utils/combine-queries";
import { accountsQuery } from "../api/accounts.queries.ts";
import { AccountForm } from "./components/AccountForm.tsx";

/** Crea una cuenta o, con `id` en la dirección, la edita. */
export function AccountFormPage() {
  const { id } = useParams();
  const query = useQuery({ ...accountsQuery, enabled: id !== undefined });
  const { error, ...retry } = combineQueries([query]);
  const account = query.data?.find((one) => one.id === id);

  function content() {
    if (!id) return <AccountForm />;
    if (account) return <AccountForm key={id} account={account} />;
    if (error) return <LoadError error={error} {...retry} />;
    if (!query.data) return <FormSkeleton label="Cargando la cuenta" rows={5} />;
    return (
      <EmptyState title="Esta cuenta no existe">Vuelve a la lista para elegir otra.</EmptyState>
    );
  }

  return (
    <Screen
      title={id ? (account?.name ?? "Cuenta") : "Nueva cuenta"}
      back={<BackButton fallback={CATALOG_PATH} />}
    >
      {content()}
    </Screen>
  );
}
