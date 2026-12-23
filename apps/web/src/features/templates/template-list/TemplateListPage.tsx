import { useState } from "react";
import { Link } from "react-router";
import { REGISTER_PATH } from "@/core/config/paths";
import { BackButton } from "@/shared/components/BackButton";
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
  const create = (
    <Link
      to={NEW_TEMPLATE_PATH}
      className="flex h-12 items-center px-3 font-medium text-primary transition-opacity active:opacity-55"
    >
      Nueva
    </Link>
  );
  return (
    <Screen title="Plantillas" back={<BackButton fallback={REGISTER_PATH} />} action={create}>
      <div className="mt-4">
        <SearchField label="Buscar plantilla" value={text} onChange={setText} />
      </div>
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
        <SkeletonRows count={8} detail className="first:mt-2" />
      </Loading>
    );
  }
  if (templates.length === 0) {
    return (
      <EmptyState title="Aún no hay plantillas">
        Crea una con «Nueva» y regístrala con un toque.
      </EmptyState>
    );
  }
  const found = templates.filter((template) => matchesSearch(template.name, text));
  const chosen = templates.find(({ id }) => id === sheet);
  return (
    <>
      {found.length === 0 && (
        <p role="status" className="mt-6 text-secondary-foreground">
          No tienes una plantilla con ese nombre. Créala con «Nueva».
        </p>
      )}
      <ul className="mt-2">
        {found.map((template) => (
          <TemplateRow
            key={template.id}
            template={template}
            details={[repeatLabel(template), placeOf(template)]}
            onUse={() => actions.register(template)}
            onOptions={() => open(template.id)}
          />
        ))}
      </ul>
      {chosen && <TemplateSheet template={chosen} actions={actions} onClose={close} canPin />}
    </>
  );
}
