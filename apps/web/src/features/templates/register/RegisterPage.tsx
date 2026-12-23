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
import { matchesSearch } from "@/shared/utils/matches-search";
import { useTemplateActions } from "../api/useTemplateActions.ts";
import { useTemplates } from "../api/useTemplates.ts";
import { CaptureCircle } from "../components/CaptureCircle.tsx";
import { TemplateRow } from "../components/TemplateRow.tsx";
import { TemplateSheet } from "../components/TemplateSheet.tsx";
import { NEW_TEMPLATE_PATH, TEMPLATES_PATH } from "../template-paths.ts";
import { dueDateOf } from "../utils/template-phrases.ts";

/** Las que se enseñan debajo de las que tocan. Las demás están en Plantillas. */
const MORE = 6;

export function RegisterPage() {
  const [text, setText] = useState("");
  const isSearching = text.trim() !== "";
  return (
    <Screen title="¿Qué registras?">
      <div className="mt-4">
        <SearchField label="Buscar plantilla" value={text} onChange={setText} />
      </div>
      {!isSearching && (
        <ActionCircles>
          <CaptureCircle type="expense" isPrimary />
          <CaptureCircle type="income" />
          <CaptureCircle type="transfer" />
          <ActionCircle to={NEW_TEMPLATE_PATH} icon={BookmarkPlus} label="Plantilla" />
        </ActionCircles>
      )}
      <Templates search={isSearching ? text : undefined} />
    </Screen>
  );
}

function Templates({ search }: { search: string | undefined }) {
  const today = useToday();
  const { templates, placeOf, error, ...retry } = useTemplates(today);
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
  const rows = (list: Template[]) => (
    <Card as="ul">
      {list.map((template) => (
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
        <Found templates={templates} search={search} rows={rows} />
      )}
      {chosen && <TemplateSheet template={chosen} actions={actions} onClose={close} />}
    </>
  );
}

type ListProps = { templates: Template[]; rows: (list: Template[]) => ReactNode };

/** Todas las que tocan y unas cuantas más. */
function Suggested({ templates, today, rows }: ListProps & { today: string }) {
  // Las que tocan van primero en `sortTemplates`.
  const dueCount = templates.filter((template) => dueDateOf(template, today)).length;
  const more = templates.slice(dueCount, dueCount + MORE);
  if (templates.length === 0) return null;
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

function Found({ templates, search, rows }: ListProps & { search: string }) {
  const found = templates.filter(({ name }) => matchesSearch(name, search));
  if (found.length > 0) return <div className="mt-5">{rows(found)}</div>;
  return (
    <p role="status" className="mt-6 px-2 text-secondary-foreground">
      No tienes una plantilla con ese nombre.
    </p>
  );
}
