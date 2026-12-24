import { Plus } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { REGISTER_PATH } from "@/core/config/paths";
import { BackButton } from "@/shared/components/BackButton";
import { Card } from "@/shared/components/Card";
import { Loading } from "@/shared/components/Loading";
import { LoadError } from "@/shared/components/LoadError";
import { Screen } from "@/shared/components/Screen";
import { SearchField } from "@/shared/components/SearchField";
import { SkeletonRows } from "@/shared/components/SkeletonRows";
import { useSheet } from "@/shared/hooks/useSheet";
import { useToday } from "@/shared/hooks/useToday";
import { useTemplateActions } from "../api/useTemplateActions.ts";
import { useTemplates } from "../api/useTemplates.ts";
import { FoundTemplates } from "../components/FoundTemplates.tsx";
import { NoTemplates } from "../components/NoTemplates.tsx";
import { TemplateRow } from "../components/TemplateRow.tsx";
import { TemplateSheet } from "../components/TemplateSheet.tsx";
import { NEW_TEMPLATE_PATH } from "../template-paths.ts";
import { repeatLabel } from "../utils/template-phrases.ts";

export function TemplateListPage() {
  const [text, setText] = useState("");
  const today = useToday();
  const list = useTemplates(today);
  const create = (
    // Con fondo, el botón se alinea con la orilla de las cards.
    <Button asChild className="mr-1 pr-5 text-primary">
      <Link to={NEW_TEMPLATE_PATH} aria-label="Nueva plantilla">
        <Plus aria-hidden className="size-5" strokeWidth={2} />
        Nueva
      </Link>
    </Button>
  );
  return (
    <Screen title="Plantillas" back={<BackButton fallback={REGISTER_PATH} />} action={create}>
      {list.templates?.length !== 0 && (
        <div className="mt-4">
          <SearchField label="Buscar plantilla" value={text} onChange={setText} />
        </div>
      )}
      <Templates list={list} today={today} text={text} />
    </Screen>
  );
}

type TemplatesProps = { list: ReturnType<typeof useTemplates>; today: string; text: string };

function Templates({ list, today, text }: TemplatesProps) {
  const { templates, placeOf, error, ...retry } = list;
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
  if (templates.length === 0) return <NoTemplates />;
  const chosen = templates.find(({ id }) => id === sheet);
  return (
    <>
      <FoundTemplates templates={templates} search={text}>
        {(found) => (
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
        )}
      </FoundTemplates>
      {chosen && <TemplateSheet template={chosen} actions={actions} onClose={close} canPin />}
    </>
  );
}
