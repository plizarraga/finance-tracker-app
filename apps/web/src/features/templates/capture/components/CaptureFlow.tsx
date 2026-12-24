import { useQueryClient } from "@tanstack/react-query";
import type { Category, Template } from "contract";
import { useState } from "react";
import { useNavigate } from "react-router";
import { REGISTER_PATH } from "@/core/config/paths";
import type { AccountName } from "@/features/accounts/api/account-names";
import { namesOf } from "@/features/movements/utils/describe-movement";
import { signedMoney } from "@/features/movements/utils/signed-money";
import { useGoBack } from "@/shared/hooks/useGoBack";
import { useToday } from "@/shared/hooks/useToday";
import { templatesQuery } from "../../api/templates.queries.ts";
import type { QueuedMovement } from "../../outbox/outbox-storage.ts";
import { outboxWriter } from "../../outbox/outbox.ts";
import { useOutbox } from "../../outbox/useOutbox.ts";
import {
  NEW_TEMPLATE_PATH,
  type NewTemplateState,
  type BlankCaptureState,
} from "../../template-paths.ts";
import { earlyNote } from "../../utils/template-phrases.ts";
import { type CaptureValues, initialValues, startFrom } from "../capture-values.ts";
import { CaptureForm, type Saved } from "./CaptureForm.tsx";
import { Confirmation } from "./Confirmation.tsx";

type Props = {
  template?: Template;
  start?: BlankCaptureState["start"] | undefined;
  /** Uno que el servidor no aceptó y se corrige. */
  corrected?: QueuedMovement | undefined;
  accounts: AccountName[];
  categories: Category[];
};

/**
 * Se captura, se confirma y, al deshacer, se vuelve a lo tecleado. Con `returnTo` se
 * regresa a esa pantalla y la confirmación es su aviso.
 */
export function CaptureFlow({ template, start, corrected, accounts, categories }: Props) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const goBack = useGoBack(start?.returnTo ?? REGISTER_PATH);
  const { queue } = useOutbox();
  const today = useToday();
  const [saved, setSaved] = useState<Saved>();
  const [undone, setUndone] = useState<CaptureValues>();

  if (!saved) {
    const known = template ?? (corrected && startFrom(corrected)) ?? start;
    return (
      <CaptureForm
        template={template}
        start={start}
        corrected={corrected}
        // Lo que se deshace ya no existe: lo que se guarde después es otro, con la nota y la plantilla de aquel.
        id={undone ? undefined : corrected?.id}
        initial={undone ?? initialValues(known, { accounts, categories })}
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
  const queued = queue.find((one) => one.id === id);

  async function undo() {
    await outboxWriter(queryClient).remove(id);
    // La plantilla regresó a la fecha que tocaba: lo que se guarde ahora vuelve a cumplirla.
    if (template && !queued)
      await queryClient.invalidateQueries({ queryKey: templatesQuery.queryKey });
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
      note={earlyNote(content, today)}
      queued={queued}
      onDone={goBack}
      onUndo={undo}
      onSaveTemplate={content.templateId ? undefined : saveTemplate}
    />
  );
}
