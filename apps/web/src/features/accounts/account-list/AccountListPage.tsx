import { Settings } from "lucide-react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { SETTINGS_PATH } from "@/features/settings/settings-path";
import { EmptyState } from "@/shared/components/EmptyState";
import { Screen } from "@/shared/components/Screen";

export function AccountListPage() {
  const settings = (
    <Button asChild variant="icon">
      <Link to={SETTINGS_PATH} aria-label="Ajustes">
        <Settings aria-hidden strokeWidth={1.8} />
      </Link>
    </Button>
  );
  return (
    <Screen title="Cuentas" action={settings}>
      <EmptyState title="Aún no hay cuentas">Aquí vas a ver el saldo de cada una.</EmptyState>
    </Screen>
  );
}
