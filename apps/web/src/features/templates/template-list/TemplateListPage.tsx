import { Search, X } from "lucide-react";
import { useRef, useState } from "react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { REGISTER_PATH } from "@/core/config/paths";
import { BackButton } from "@/shared/components/BackButton";
import { EmptyState } from "@/shared/components/EmptyState";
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
import { NEW_TEMPLATE_PATH } from "../template-paths.ts";
import { matchesSearch } from "../utils/template-content.ts";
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
      <SearchField value={text} onChange={setText} />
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
  const found = templates.filter((template) => matchesSearch(template, text));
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

function SearchField({ value, onChange }: { value: string; onChange: (text: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div
      role="search"
      className="mt-4 flex h-13 items-center gap-2.5 rounded-full border bg-card pr-0.5 pl-[18px] text-muted-foreground focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary"
    >
      <Search aria-hidden className="size-5 shrink-0" strokeWidth={1.8} />
      <input
        ref={input}
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        aria-label="Buscar plantilla"
        placeholder="Buscar"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
        className="h-12 min-w-0 flex-1 text-foreground outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <Button
          variant="icon"
          aria-label="Borrar búsqueda"
          onClick={() => {
            onChange("");
            input.current?.focus();
          }}
        >
          <X aria-hidden className="size-5" strokeWidth={1.8} />
        </Button>
      )}
    </div>
  );
}
