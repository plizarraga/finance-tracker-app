import { useQuery } from "@tanstack/react-query";
import type { Account, Category } from "contract";
import { type ReactNode, useId } from "react";
import { Link } from "react-router";
import { Skeleton } from "@/components/ui/skeleton";
import { KIND_LABELS as ACCOUNT_KIND_LABELS } from "@/features/accounts/account-kinds";
import { accountPath, NEW_ACCOUNT_PATH } from "@/features/accounts/account-paths";
import { accountsQuery } from "@/features/accounts/api/accounts.queries";
import { categoriesQuery } from "@/features/categories/api/categories.queries";
import { KIND_LABELS as CATEGORY_KIND_LABELS } from "@/features/categories/category-kinds";
import { categoryPath, newCategoryPath } from "@/features/categories/category-paths";
import { BackButton } from "@/shared/components/BackButton";
import { Loading } from "@/shared/components/Loading";
import { LoadError } from "@/shared/components/LoadError";
import { NavRow } from "@/shared/components/NavRow";
import { Screen } from "@/shared/components/Screen";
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
      <Section title="Cuentas" add={{ to: NEW_ACCOUNT_PATH, label: "Nueva cuenta" }}>
        {accounts.data.filter((account) => !account.archived).map(accountRow)}
      </Section>
      <Section
        title="Categorías de gasto"
        add={{ to: newCategoryPath("expense"), label: "Nueva categoría de gasto" }}
      >
        {categoryRows("expense")}
      </Section>
      <Section
        title="Categorías de ingreso"
        add={{ to: newCategoryPath("income"), label: "Nueva categoría de ingreso" }}
      >
        {categoryRows("income")}
      </Section>
      {archived.length > 0 && <Section title="Archivadas">{archived}</Section>}
    </>
  );
}

type SectionProps = { title: string; add?: { to: string; label: string }; children: ReactNode[] };

function Section({ title, add, children }: SectionProps) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="mt-5">
      <div className="flex min-h-12 items-center justify-between">
        <h2 id={id} className="text-sm font-medium text-muted-foreground">
          {title}
        </h2>
        {add && (
          <Link
            to={add.to}
            aria-label={add.label}
            className="-mr-3 flex h-12 items-center px-3 font-medium text-primary transition-opacity active:opacity-55"
          >
            Nueva
          </Link>
        )}
      </div>
      {children.length > 0 ? (
        <ul>{children}</ul>
      ) : (
        <p className="border-b pb-4 text-secondary-foreground">Aún no hay ninguna.</p>
      )}
    </section>
  );
}

function CatalogSkeleton() {
  return (
    <Loading label="Cargando cuentas y categorías">
      {[4, 5].map((count) => (
        <div key={count} className="mt-5">
          <div className="flex h-12 items-center">
            <Skeleton className="h-2.5 w-25" />
          </div>
          <SkeletonRows count={count} detail amount={false} />
        </div>
      ))}
    </Loading>
  );
}
