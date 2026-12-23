import { EmptyState } from "@/shared/components/EmptyState";

/** Sale en Registrar y en Plantillas, donde el botón para crearla se llama distinto. */
export function NoTemplates() {
  return (
    <EmptyState title="Aún no hay plantillas">
      Crea la primera y después regístrala con un toque.
    </EmptyState>
  );
}
