import type { Template } from "contract";
import { BookmarkPlus } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Link } from "react-router";
import { ActionCircle, ActionCircles } from "@/shared/components/ActionCircles";
import { Card } from "@/shared/components/Card";
import { Loading } from "@/shared/components/Loading";
import { LoadError } from "@/shared/components/LoadError";
import { Screen } from "@/shared/components/Screen";
import { SearchField } from "@/shared/components/SearchField";
import { Section } from "@/shared/components/Section";
import { SkeletonRows } from "@/shared/components/SkeletonRows";
import { useSheet } from "@/shared/hooks/useSheet";
import { useToday } from "@/shared/hooks/useToday";
import { OutboxStatus } from "../outbox/components/OutboxStatus.tsx";
import { useTemplateActions } from "../api/useTemplateActions.ts";
import { useTemplates } from "../api/useTemplates.ts";
import { CaptureCircle } from "../components/CaptureCircle.tsx";
import { FoundTemplates } from "../components/FoundTemplates.tsx";
import { NoTemplates } from "../components/NoTemplates.tsx";
import { TemplateRow } from "../components/TemplateRow.tsx";
import { TemplateSheet } from "../components/TemplateSheet.tsx";
import { NEW_TEMPLATE_PATH, TEMPLATES_PATH } from "../template-paths.ts";
import { dueDateOf } from "../utils/template-phrases.ts";

/** Las que se enseñan debajo de las que tocan. Las demás están en Plantillas. */
const MORE = 6;

export function RegisterPage() {
  const [text, setText] = useState("");
  const today = useToday();
  const list = useTemplates(today);
  const isEmpty = list.templates?.length === 0;
  const isSearching = !isEmpty && text.trim() !== "";
  return (
    <Screen title="¿Qué registras?">
      <OutboxStatus />
      {!isEmpty && (
        <div className="mt-4">
          <SearchField label="Buscar plantilla" value={text} onChange={setText} />
        </div>
      )}
      {!isSearching && (
        <ActionCircles>
          <CaptureCircle type="expense" isPrimary />
          <CaptureCircle type="income" />
          <CaptureCircle type="transfer" />
          <ActionCircle to={NEW_TEMPLATE_PATH} icon={BookmarkPlus} label="Nueva plantilla" />
        </ActionCircles>
      )}
      <Templates list={list} today={today} search={isSearching ? text : undefined} />
    </Screen>
  );
}

type TemplatesProps = {
  list: ReturnType<typeof useTemplates>;
  today: string;
  search: string | undefined;
};

function Templates({ list, today, search }: TemplatesProps) {
  const { templates, placeOf, error, ...retry } = list;
  const actions = useTemplateActions(today);
  const { sheet, open, close } = useSheet();

  if (error) return <LoadError error={error} {...retry} />;
  if (!templates) {
    return (
      <Loading label="Cargando plantillas">
        <SkeletonRows count={7} detail icon className="mt-6" />
      </Loading>
    );
  }
  if (templates.length === 0) return <NoTemplates />;
  const rows = (shown: Template[]) => (
    <Card as="ul">
      {shown.map((template) => (
        <TemplateRow
          key={template.id}
          template={template}
          details={[placeOf(template)]}
          today={today}
          onUse={() => actions.register(template)}
          {...(dueDateOf(template, today) && { onOptions: () => open(template.id) })}
        />
      ))}
    </Card>
  );
  const chosen = templates.find(({ id }) => id === sheet);
  return (
    <>
      {search === undefined ? (
        <Suggested templates={templates} today={today} rows={rows} />
      ) : (
        <FoundTemplates templates={templates} search={search}>
          {(found) => <div className="mt-5">{rows(found)}</div>}
        </FoundTemplates>
      )}
      {chosen && <TemplateSheet template={chosen} actions={actions} onClose={close} />}
    </>
  );
}

type SuggestedProps = {
  templates: Template[];
  today: string;
  rows: (shown: Template[]) => ReactNode;
};

/** Todas las que tocan y unas cuantas más. */
function Suggested({ templates, today, rows }: SuggestedProps) {
  // Las que tocan van primero en `sortTemplates`.
  const dueCount = templates.filter((template) => dueDateOf(template, today)).length;
  const more = templates.slice(dueCount, dueCount + MORE);
  const seeAll = (
    <Link
      to={TEMPLATES_PATH}
      className="-mt-4 -mb-2 flex h-12 items-center rounded-full px-2 pt-2 text-[15px] font-medium text-primary transition-opacity active:opacity-55"
    >
      Ver todas
    </Link>
  );
  return (
    <>
      {dueCount > 0 && (
        <Section title="Te toca" action={more.length === 0 && seeAll}>
          {rows(templates.slice(0, dueCount))}
        </Section>
      )}
      {more.length > 0 && (
        <Section title="Plantillas" action={seeAll}>
          {rows(more)}
        </Section>
      )}
    </>
  );
}
