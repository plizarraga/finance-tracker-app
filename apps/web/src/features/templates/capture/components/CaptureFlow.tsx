import { useQueryClient } from "@tanstack/react-query";
import type { Category, Template } from "contract";
import { useState } from "react";
import { useNavigate } from "react-router";
import { REGISTER_PATH } from "@/core/config/paths";
import type { AccountName } from "@/features/accounts/api/account-names";
import { deleteMovement } from "@/features/movements/api/movement-writes";
import { namesOf } from "@/features/movements/utils/describe-movement";
import { signedMoney } from "@/features/movements/utils/signed-money";
import { useGoBack } from "@/shared/hooks/useGoBack";
import { templatesQuery } from "../../api/templates.queries.ts";
import {
  NEW_TEMPLATE_PATH,
  type NewTemplateState,
  type BlankCaptureState,
} from "../../template-paths.ts";
import { type CaptureValues, initialValues } from "../capture-values.ts";
import { CaptureForm, type Saved } from "./CaptureForm.tsx";
import { Confirmation } from "./Confirmation.tsx";

type Props = {
  template?: Template;
  start?: BlankCaptureState["start"] | undefined;
  accounts: AccountName[];
  categories: Category[];
};

/**
 * Se captura, se confirma y, al deshacer, se vuelve a lo tecleado. Con `returnTo` se
 * regresa a esa pantalla y la confirmación es su aviso.
 */
export function CaptureFlow({ template, start, accounts, categories }: Props) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const goBack = useGoBack(start?.returnTo ?? REGISTER_PATH);
  const [saved, setSaved] = useState<Saved>();
  const [undone, setUndone] = useState<CaptureValues>();

  if (!saved) {
    return (
      <CaptureForm
        template={template}
        start={start}
        initial={undone ?? initialValues(template ?? start, { accounts, categories })}
        accounts={accounts}
        categories={categories}
        onSaved={start?.returnTo ? goBack : setSaved}
      />
    );
  }

  const { id, content, values } = saved;
  const names = namesOf(accounts, categories);
  const title = content.name || names.get(values.categoryId) || "";
  const account = names.get(values.accountId) ?? "";

  async function undo() {
    await deleteMovement(queryClient, id);
    // La plantilla regresó a la fecha que tocaba: lo que se guarde ahora vuelve a cumplirla.
    if (template) await queryClient.invalidateQueries({ queryKey: templatesQuery.queryKey });
    setUndone(values);
    setSaved(undefined);
  }

  function saveTemplate() {
    const { kind: type, categoryId, accountId, toAccountId } = values;
    const isTransfer = type === "transfer";
    const draft: NewTemplateState["draft"] = {
      type,
      name: title,
      cents: content.cents,
      accountId,
      toAccountId: isTransfer ? toAccountId : null,
      categoryId: isTransfer ? null : categoryId,
      note: "",
    };
    // El movimiento ya quedó: volver desde la plantilla lleva a Registrar, no a esta confirmación.
    void navigate(NEW_TEMPLATE_PATH, {
      replace: true,
      state: { draft } satisfies NewTemplateState,
    });
  }

  return (
    <Confirmation
      amount={signedMoney({ type: values.kind, cents: content.cents })}
      summary={
        values.kind === "transfer"
          ? `De ${account} a ${names.get(values.toAccountId) ?? ""}`
          : `${title}, ${account}`
      }
      onDone={goBack}
      onUndo={undo}
      onSaveTemplate={template ? undefined : saveTemplate}
    />
  );
}
