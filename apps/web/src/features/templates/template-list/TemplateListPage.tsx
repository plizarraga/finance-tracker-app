import { BookmarkPlus } from "lucide-react";
import { useState } from "react";
import { REGISTER_PATH } from "@/core/config/paths";
import { ActionCircle, ActionCircles } from "@/shared/components/ActionCircles";
import { BackButton } from "@/shared/components/BackButton";
import { Card } from "@/shared/components/Card";
import { EmptyState } from "@/shared/components/EmptyState";
import { Loading } from "@/shared/components/Loading";
import { LoadError } from "@/shared/components/LoadError";
import { Screen } from "@/shared/components/Screen";
import { SearchField } from "@/shared/components/SearchField";
import { SkeletonRows } from "@/shared/components/SkeletonRows";
import { useSheet } from "@/shared/hooks/useSheet";
import { useToday } from "@/shared/hooks/useToday";
import { matchesSearch } from "@/shared/utils/matches-search";
import { useTemplateActions } from "../api/useTemplateActions.ts";
import { useTemplates } from "../api/useTemplates.ts";
import { TemplateRow } from "../components/TemplateRow.tsx";
import { TemplateSheet } from "../components/TemplateSheet.tsx";
import { NEW_TEMPLATE_PATH } from "../template-paths.ts";
import { repeatLabel } from "../utils/template-phrases.ts";

export function TemplateListPage() {
  const [text, setText] = useState("");
  return (
    <Screen title="Plantillas" back={<BackButton fallback={REGISTER_PATH} />}>
      <div className="mt-4">
        <SearchField label="Buscar plantilla" value={text} onChange={setText} />
      </div>
      {text.trim() === "" && (
        <ActionCircles>
          <ActionCircle to={NEW_TEMPLATE_PATH} icon={BookmarkPlus} label="Plantilla" isPrimary />
        </ActionCircles>
      )}
      <Templates text={text} />
    </Screen>
  );
}

function Templates({ text }: { text: string }) {
  const today = useToday();
  const { templates, placeOf, error, ...retry } = useTemplates(today);
  const actions = useTemplateActions(today);
  const { sheet, open, close } = useSheet();

  if (error) return <LoadError error={error} {...retry} />;
  if (!templates) {
    return (
      <Loading label="Cargando plantillas">
        <SkeletonRows count={8} detail icon className="mt-6" />
      </Loading>
    );
  }
  if (templates.length === 0) {
    return (
      <EmptyState title="Aún no hay plantillas">
        Crea una con «Plantilla» y regístrala con un toque.
      </EmptyState>
    );
  }
  const found = templates.filter((template) => matchesSearch(template.name, text));
  if (found.length === 0) {
    return (
      <p role="status" className="mt-6 px-2 text-secondary-foreground">
        No tienes una plantilla con ese nombre.
      </p>
    );
  }
  const chosen = templates.find(({ id }) => id === sheet);
  return (
    <>
      <Card as="ul" className="mt-6">
        {found.map((template) => (
          <TemplateRow
            key={template.id}
            template={template}
            details={[repeatLabel(template), placeOf(template)]}
            today={today}
            onUse={() => actions.register(template)}
            onOptions={() => open(template.id)}
          />
        ))}
      </Card>
      {chosen && <TemplateSheet template={chosen} actions={actions} onClose={close} canPin />}
    </>
  );
}
