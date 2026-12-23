import { EmptyState } from "@/shared/components/EmptyState";
import { Screen } from "@/shared/components/Screen";

export function RegisterPage() {
  return (
    <Screen title="¿Qué registras?">
      <EmptyState title="Aún no hay plantillas">
        Aquí van a estar, para registrar con un toque.
      </EmptyState>
    </Screen>
  );
}
