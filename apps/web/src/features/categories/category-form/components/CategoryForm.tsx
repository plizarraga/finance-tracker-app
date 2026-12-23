import type { Category } from "contract";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { CATALOG_PATH } from "@/features/settings/settings-path";
import { Card } from "@/shared/components/Card";
import { FieldRow } from "@/shared/components/FieldRow";
import { FormActions } from "@/shared/components/FormActions";
import { SwitchRow } from "@/shared/components/SwitchRow";
import { useFormAction } from "@/shared/hooks/useFormAction";
import { useGoBack } from "@/shared/hooks/useGoBack";
import { archiveQuestion } from "@/shared/utils/archive-question";
import { useCategoryActions } from "../../api/useCategoryActions.ts";

type Props = { kind: Category["kind"]; category?: Category };

export function CategoryForm({ kind, category }: Props) {
  // Uno por formulario abierto: reintentar no crea otra.
  const [newId] = useState(() => crypto.randomUUID());
  const form = useForm({
    defaultValues: { name: category?.name ?? "", essential: category?.essential ?? false },
  });
  const { errors } = form.formState;
  const actions = useCategoryActions();
  const { isPending, run } = useFormAction({
    form,
    fieldOf: { category_name_taken: "name" },
    onDone: useGoBack(CATALOG_PATH),
  });

  const submit = form.handleSubmit(({ name, essential }) => {
    const content = { name: name.trim(), essential };
    run(() =>
      category ? actions.edit(category.id, content) : actions.create(newId, kind, content),
    );
  });

  return (
    <form noValidate onSubmit={submit} className="mt-3 flex flex-1 flex-col">
      <Card>
        <FieldRow
          label="Nombre"
          error={errors.name?.message}
          field={form.register("name", {
            validate: (name) => name.trim() !== "" || "Escribe un nombre.",
          })}
        >
          {(input) => <input {...input} autoComplete="off" maxLength={60} />}
        </FieldRow>
        {kind === "expense" && (
          <Controller
            control={form.control}
            name="essential"
            render={({ field }) => (
              <SwitchRow
                label="Es esencial"
                detail="No puedes dejar de pagarla"
                checked={field.value}
                onChange={field.onChange}
              />
            )}
          />
        )}
      </Card>
      <FormActions
        error={errors.root?.server?.message}
        isPending={isPending}
        secondary={
          category?.archived
            ? {
                label: "Restaurar categoría",
                onClick: () => run(() => actions.setArchived(category.id, false)),
              }
            : undefined
        }
        destructive={
          category && !category.archived
            ? {
                ...archiveQuestion(category.name),
                action: "Archivar categoría",
                onConfirm: () => run(() => actions.setArchived(category.id, true)),
              }
            : undefined
        }
      />
    </form>
  );
}
