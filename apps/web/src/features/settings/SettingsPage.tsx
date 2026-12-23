import { ACCOUNTS_PATH } from "@/features/accounts/account-paths";
import { errorMessage } from "@/core/http/client";
import { useSignOut } from "@/features/auth/api/session.queries";
import { BackButton } from "@/shared/components/BackButton";
import { FormError } from "@/shared/components/FormError";
import { NavRow } from "@/shared/components/NavRow";
import { Screen } from "@/shared/components/Screen";
import { CATALOG_PATH, THEME_PATH } from "./settings-path.ts";
import { currentTheme, THEMES } from "./theme/theme.ts";

export function SettingsPage() {
  const signOut = useSignOut();
  const theme = THEMES.find((option) => option.theme === currentTheme());
  return (
    <Screen title="Preferencias" back={<BackButton fallback={ACCOUNTS_PATH} />}>
      <ul className="mt-5">
        <NavRow to={THEME_PATH} title="Tema" value={theme?.label ?? ""} />
        <NavRow to={CATALOG_PATH} title="Cuentas y categorías" />
      </ul>
      <button
        type="button"
        className="flex h-16 w-full items-center text-left text-secondary-foreground transition-opacity active:opacity-55 disabled:opacity-55"
        disabled={signOut.isPending}
        onClick={() => signOut.mutate()}
      >
        {signOut.isPending ? "Cerrando sesión…" : "Cerrar sesión"}
      </button>
      <FormError message={signOut.error ? errorMessage(signOut.error) : undefined} />
    </Screen>
  );
}
