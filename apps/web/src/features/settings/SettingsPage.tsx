import { ACCOUNTS_PATH } from "@/features/accounts/account-paths";
import { ASSISTANTS_PATH } from "@/features/assistants/assistant-paths";
import { errorMessage } from "@/core/http/client";
import { useSignOut } from "@/features/auth/api/session.queries";
import { BackButton } from "@/shared/components/BackButton";
import { Card } from "@/shared/components/Card";
import { FormError } from "@/shared/components/FormError";
import { NavRow } from "@/shared/components/NavRow";
import { Screen } from "@/shared/components/Screen";
import { CATALOG_PATH, NOTIFICATIONS_PATH, THEME_PATH } from "./settings-path.ts";
import { currentTheme, THEMES } from "./theme/theme.ts";

export function SettingsPage() {
  const signOut = useSignOut();
  const theme = THEMES.find((option) => option.theme === currentTheme());
  return (
    <Screen title="Preferencias" back={<BackButton fallback={ACCOUNTS_PATH} />}>
      <Card as="ul" className="mt-3">
        <NavRow to={THEME_PATH} title="Tema" value={theme?.label ?? ""} />
        <NavRow to={NOTIFICATIONS_PATH} title="Notificaciones" />
        <NavRow to={CATALOG_PATH} title="Cuentas y categorías" />
        <NavRow to={ASSISTANTS_PATH} title="Asistentes" />
      </Card>
      <button
        type="button"
        className="mt-4 flex h-16 w-full items-center rounded-card bg-card px-4 text-left font-medium transition-opacity active:opacity-55 disabled:opacity-55"
        disabled={signOut.isPending}
        onClick={() => signOut.mutate()}
      >
        {signOut.isPending ? "Cerrando sesión…" : "Cerrar sesión"}
      </button>
      <FormError message={signOut.error ? errorMessage(signOut.error) : undefined} />
    </Screen>
  );
}
