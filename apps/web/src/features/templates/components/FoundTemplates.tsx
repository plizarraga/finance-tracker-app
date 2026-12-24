import type { Template } from "contract";
import type { ReactNode } from "react";
import { matchesSearch } from "@/shared/utils/matches-search";

type Props = {
  templates: Template[];
  search: string;
  children: (found: Template[]) => ReactNode;
};

/** Las plantillas cuyo nombre coincide con lo que se busca, o que no hay ninguna. */
export function FoundTemplates({ templates, search, children }: Props) {
  const found = templates.filter(({ name }) => matchesSearch(name, search));
  if (found.length > 0) return children(found);
  return (
    <p role="status" className="mt-6 px-2 text-secondary-foreground wrap-anywhere">
      Nada coincide con «{search.trim()}».
    </p>
  );
}
