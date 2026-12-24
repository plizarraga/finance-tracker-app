import { useQuery } from "@tanstack/react-query";
import type { Account, Category } from "contract";
import { ArrowDownToLine, Plus, ShoppingBag } from "lucide-react";
import type { ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { KIND_LABELS as ACCOUNT_KIND_LABELS } from "@/features/accounts/account-kinds";
import { accountPath, NEW_ACCOUNT_PATH } from "@/features/accounts/account-paths";
import { accountsQuery } from "@/features/accounts/api/accounts.queries";
import { categoriesQuery } from "@/features/categories/api/categories.queries";
import { KIND_LABELS as CATEGORY_KIND_LABELS } from "@/features/categories/category-kinds";
import { categoryPath, newCategoryPath } from "@/features/categories/category-paths";
import { ActionCircle, ActionCircles } from "@/shared/components/ActionCircles";
import { BackButton } from "@/shared/components/BackButton";
import { Card } from "@/shared/components/Card";
import { Loading } from "@/shared/components/Loading";
import { LoadError } from "@/shared/components/LoadError";
import { NavRow } from "@/shared/components/NavRow";
import { Screen } from "@/shared/components/Screen";
import { Section } from "@/shared/components/Section";
import { SkeletonRows } from "@/shared/components/SkeletonRows";
import { combineQueries } from "@/shared/utils/combine-queries";
import { SETTINGS_PATH } from "../settings-path.ts";

export function CatalogPage() {
  return (
    <Screen title="Cuentas y categorías" back={<BackButton fallback={SETTINGS_PATH} />}>
      <Catalog />
    </Screen>
  );
}

function Catalog() {
  const accounts = useQuery(accountsQuery);
  const categories = useQuery(categoriesQuery);
  const { error, ...retry } = combineQueries([accounts, categories]);

  if (error) return <LoadError error={error} {...retry} />;
  if (!accounts.data || !categories.data) return <CatalogSkeleton />;

  const accountRow = (account: Account) => (
    <NavRow
      key={account.id}
      to={accountPath(account.id)}
      title={account.name}
      detail={ACCOUNT_KIND_LABELS[account.kind]}
    />
  );
  const categoryRow = ({ id, name }: Category, detail?: string) => (
    <NavRow key={id} to={categoryPath(id)} title={name} detail={detail} />
  );
  const categoryRows = (kind: Category["kind"]) =>
    categories.data
      .filter((category) => category.kind === kind && !category.archived)
      .map((category) => categoryRow(category, category.essential ? "Esencial" : undefined));

  const archived = [
    ...accounts.data.filter((account) => account.archived).map(accountRow),
    ...categories.data
      .filter((category) => category.archived)
      .map((category) => categoryRow(category, CATEGORY_KIND_LABELS[category.kind])),
  ];
  return (
    <>
      <ActionCircles>
        <ActionCircle to={NEW_ACCOUNT_PATH} icon={Plus} label="Nueva cuenta" isPrimary />
        <ActionCircle
          to={newCategoryPath("expense")}
          icon={ShoppingBag}
          label="Nueva categoría de gasto"
        />
        <ActionCircle
          to={newCategoryPath("income")}
          icon={ArrowDownToLine}
          label="Nueva categoría de ingreso"
        />
      </ActionCircles>
      <Group title="Cuentas">
        {accounts.data.filter((account) => !account.archived).map(accountRow)}
      </Group>
      <Group title="Categorías de gasto">{categoryRows("expense")}</Group>
      <Group title="Categorías de ingreso">{categoryRows("income")}</Group>
      {archived.length > 0 && <Group title="Archivadas">{archived}</Group>}
    </>
  );
}

function Group({ title, children }: { title: string; children: ReactNode[] }) {
  return (
    <Section title={title}>
      {children.length > 0 ? (
        <Card as="ul">{children}</Card>
      ) : (
        <Card>
          <p className="py-4 text-secondary-foreground">Aún no hay ninguna.</p>
        </Card>
      )}
    </Section>
  );
}

function CatalogSkeleton() {
  return (
    <Loading label="Cargando cuentas y categorías">
      {[4, 5].map((count) => (
        <div key={count} className="mt-6">
          <Skeleton className="mx-2 mt-1 mb-3 h-4 w-32" />
          <SkeletonRows count={count} detail amount={false} />
        </div>
      ))}
    </Loading>
  );
}
