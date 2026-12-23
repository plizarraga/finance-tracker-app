import { EmptyState } from "@/shared/components/EmptyState";

/** Va debajo del círculo «Plantilla», que es donde se crea la primera. */
export function NoTemplates() {
  return (
    <EmptyState title="Aún no hay plantillas">
      Crea una con «Plantilla» y regístrala con un toque.
    </EmptyState>
  );
}
