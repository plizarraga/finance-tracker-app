import { useQuery } from "@tanstack/react-query";
import { ASSISTANTS_PATH } from "@/features/assistants/assistant-paths";
import { ConnectedCount } from "@/features/assistants/components/ConnectedCount";
import { errorMessage } from "@/core/http/client";
import { useLeave } from "@/features/auth/useLeave";
import { passkeysQuery } from "@/features/passkeys/api/passkeys.queries";
import { PasskeyCount } from "@/features/passkeys/components/PasskeyCount";
import { PASSKEYS_PATH } from "@/features/passkeys/passkeys-path";
import { Card } from "@/shared/components/Card";
import { ConfirmSheet } from "@/shared/components/ConfirmSheet";
import { FormError } from "@/shared/components/FormError";
import { NavRow } from "@/shared/components/NavRow";
import { useSheet } from "@/shared/hooks/useSheet";
import { Person } from "./components/Person.tsx";
import { releaseLine } from "./release.ts";
import { CATALOG_PATH, NOTIFICATIONS_PATH, THEME_PATH } from "./settings-path.ts";
import { currentTheme, THEMES } from "./theme/theme.ts";

/** La hoja que pregunta y, si falta algo por enviar, avisa que se pierde. */
const SIGN_OUT = "sign-out";

/** Qué hace falta para volver a entrar. Si la lista no llegó no se sabe, y se dicen los dos casos. */
function neededToReturn(passkeys: unknown[] | undefined): string {
  if (!passkeys) return "una passkey o, si no tienes, tu correo y tu contraseña";
  return passkeys.length > 0 ? "una passkey" : "tu correo y tu contraseña";
}

export function SettingsPage() {
  const { signOut, loss, action } = useLeave();
  const { sheet, open, close, closeThen } = useSheet();
  const { data: passkeys } = useQuery(passkeysQuery);
  const theme = THEMES.find((option) => option.theme === currentTheme());
  return (
    <>
      <title>Tú · Finanzas</title>
      {/* La foto y el nombre ya dicen qué pantalla es: el título solo se lee en voz alta. */}
      <h1 className="sr-only">Tú</h1>
      <Person />
      <Card as="ul" className="mt-6">
        <NavRow to={THEME_PATH} title="Apariencia" detail={theme?.label} />
        <NavRow to={CATALOG_PATH} title="Cuentas y categorías" />
        <NavRow to={NOTIFICATIONS_PATH} title="Notificaciones" />
        <NavRow to={ASSISTANTS_PATH} title="Asistentes" value={<ConnectedCount />} />
        <NavRow to={PASSKEYS_PATH} title="Passkeys" value={<PasskeyCount />} />
      </Card>
      <button
        type="button"
        aria-haspopup="dialog"
        className="mt-8 flex h-16 w-full items-center rounded-card bg-card px-4 text-left font-medium text-destructive transition-opacity active:opacity-55 disabled:opacity-55"
        disabled={signOut.isPending}
        onClick={() => open(SIGN_OUT)}
      >
        {signOut.isPending ? "Cerrando sesión…" : "Cerrar sesión"}
      </button>
      <FormError message={signOut.error ? errorMessage(signOut.error) : undefined} />
      <p className="mt-6 text-center text-sm text-muted-foreground">{releaseLine()}</p>
      {sheet === SIGN_OUT && (
        <ConfirmSheet
          title="¿Cerrar sesión?"
          consequence={loss || `Para volver a entrar vas a necesitar ${neededToReturn(passkeys)}.`}
          action={action}
          onConfirm={() => closeThen(() => signOut.mutate())}
          onClose={close}
        />
      )}
    </>
  );
}
