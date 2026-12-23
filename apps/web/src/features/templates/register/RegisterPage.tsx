import { Search } from "lucide-react";
import { Link } from "react-router";
import { useNoticeState } from "@/core/notice/ActionNoticeProvider";
import { Loading } from "@/shared/components/Loading";
import { LoadError } from "@/shared/components/LoadError";
import { Screen } from "@/shared/components/Screen";
import { SkeletonRows } from "@/shared/components/SkeletonRows";
import { useSheet } from "@/shared/hooks/useSheet";
import { useToday } from "@/shared/hooks/useToday";
import { useTemplateActions } from "../api/useTemplateActions.ts";
import { useTemplates } from "../api/useTemplates.ts";
import { TemplateRow } from "../components/TemplateRow.tsx";
import { TemplateSheet } from "../components/TemplateSheet.tsx";
import { OTHER_PATH, TEMPLATES_PATH } from "../template-paths.ts";
import { dueLabel } from "../utils/template-phrases.ts";

/** Las que se enseñan debajo de las que tocan. Las demás están en Plantillas. */
const MORE = 6;

export function RegisterPage() {
  return (
    <Screen title="¿Qué registras?">
      <Templates />
      <SearchPill />
    </Screen>
  );
}

function Templates() {
  const today = useToday();
  const { templates, placeOf, error, ...retry } = useTemplates(today);
  const actions = useTemplateActions(today);
  const { sheet, open, close } = useSheet();

  if (error) return <LoadError error={error} {...retry} />;
  if (!templates) {
    return (
      <Loading label="Cargando plantillas">
        <SkeletonRows count={7} detail className="mt-3 first:mt-3 not-first:mt-0" />
      </Loading>
    );
  }
  // Las que tocan van primero en `sortTemplates`.
  const dueCount = templates.filter((template) => dueLabel(template, today)).length;
  const shown = templates.slice(0, dueCount + MORE);
  const chosen = templates.find(({ id }) => id === sheet);
  return (
    <>
      <ul className="mt-3">
        {shown.map((template) => {
          const due = dueLabel(template, today);
          return (
            <TemplateRow
              key={template.id}
              template={template}
              details={[due, placeOf(template)]}
              isDue={due !== undefined}
              onUse={() => actions.register(template)}
              {...(due && { onOptions: () => open(template.id) })}
            />
          );
        })}
      </ul>
      <Link
        to={OTHER_PATH}
        className="flex h-[62px] items-center font-medium text-primary transition-opacity active:opacity-55"
      >
        Otro
      </Link>
      {chosen && <TemplateSheet template={chosen} actions={actions} onClose={close} />}
    </>
  );
}

/** Comparte lugar con el aviso: mientras hay uno, no está. */
function SearchPill() {
  const { current } = useNoticeState();
  if (current) return null;
  return (
    <div
      data-bottom-bar
      className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--tab-bar)+20px)] px-6"
    >
      <Link
        to={TEMPLATES_PATH}
        className="pointer-events-auto mx-auto flex h-13 max-w-[432px] items-center gap-2.5 rounded-full border bg-card px-[18px] text-muted-foreground transition-opacity active:opacity-55"
      >
        <Search aria-hidden className="size-5" strokeWidth={1.8} />
        Buscar plantilla
      </Link>
    </div>
  );
}
