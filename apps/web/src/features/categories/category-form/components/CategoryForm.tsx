import type { Category } from "contract";
import { type FormEvent, useRef, useState } from "react";
import { CATALOG_PATH } from "@/features/settings/settings-path";
import { FieldRow } from "@/shared/components/FieldRow";
import { FormActions } from "@/shared/components/FormActions";
import { SwitchRow } from "@/shared/components/SwitchRow";
import { useFormAction } from "@/shared/hooks/useFormAction";
import { useGoBack } from "@/shared/hooks/useGoBack";
import { useCategoryActions } from "../../api/useCategoryActions.ts";

type Props = { kind: Category["kind"]; category?: Category };

export function CategoryForm({ kind, category }: Props) {
  const form = useRef<HTMLFormElement>(null);
  // Uno por formulario abierto: reintentar no crea otra.
  const [newId] = useState(() => crypto.randomUUID());
  const [name, setName] = useState(category?.name ?? "");
  const [essential, setEssential] = useState(category?.essential ?? false);
  const actions = useCategoryActions();
  const { errors, isPending, run, reject, clearError } = useFormAction<"name">({
    form,
    fieldOf: { category_name_taken: "name" },
    onDone: useGoBack(CATALOG_PATH),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    const content = { name: name.trim(), essential };
    if (!content.name) return reject({ name: "Escribe un nombre." });
    run(() =>
      category ? actions.edit(category.id, content) : actions.create(newId, kind, content),
    );
  }

  return (
    <form ref={form} noValidate onSubmit={submit} className="mt-5 flex flex-1 flex-col">
      <FieldRow label="Nombre" error={errors.name}>
        {(field) => (
          <input
            {...field}
            autoComplete="off"
            maxLength={60}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              clearError("name");
            }}
          />
        )}
      </FieldRow>
      {kind === "expense" && (
        <SwitchRow
          label="Es esencial"
          detail="No puedes dejar de pagarla"
          checked={essential}
          onChange={setEssential}
        />
      )}
      <FormActions
        error={errors.form}
        isPending={isPending}
        secondary={
          category && {
            label: category.archived ? "Restaurar categoría" : "Archivar categoría",
            onClick: () => run(() => actions.setArchived(category.id, !category.archived)),
          }
        }
      />
    </form>
  );
}
