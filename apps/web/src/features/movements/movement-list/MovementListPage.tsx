import { EmptyState } from "@/shared/components/EmptyState";
import { Screen } from "@/shared/components/Screen";

export function MovementListPage() {
  return (
    <Screen title="Movimientos">
      <EmptyState title="Aún no hay movimientos">Aquí vas a ver lo que registres.</EmptyState>
    </Screen>
  );
}
