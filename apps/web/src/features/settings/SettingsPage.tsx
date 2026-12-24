import { ASSISTANTS_PATH } from "@/features/assistants/assistant-paths";
import { DisconnectedCount } from "@/features/assistants/components/DisconnectedCount";
import { errorMessage } from "@/core/http/client";
import { useSignOut } from "@/features/auth/api/session.queries";
import { lossOnSignOut } from "@/features/templates/outbox/queue-phrases";
import { useOutbox } from "@/features/templates/outbox/useOutbox";
import { Card } from "@/shared/components/Card";
import { ConfirmSheet } from "@/shared/components/ConfirmSheet";
import { FormError } from "@/shared/components/FormError";
import { NavRow } from "@/shared/components/NavRow";
import { Screen } from "@/shared/components/Screen";
import { useSheet } from "@/shared/hooks/useSheet";
import { Person } from "./components/Person.tsx";
import { readRelease } from "./release.ts";
import { CATALOG_PATH, NOTIFICATIONS_PATH, THEME_PATH } from "./settings-path.ts";
import { currentTheme, THEMES } from "./theme/theme.ts";

/** La hoja que pregunta y, si falta algo por enviar, avisa que se pierde. */
const SIGN_OUT = "sign-out";

export function SettingsPage() {
  const { outbox, ...state } = useOutbox();
  const loss = lossOnSignOut(state);
  const signOut = useSignOut({ onSignedOut: outbox.forget });
  const { sheet, open, close, closeThen } = useSheet();
  const theme = THEMES.find((option) => option.theme === currentTheme());
  const release = readRelease();
  return (
    <Screen title="Preferencias" badge={release.isStaging && <StagingBadge />}>
      <Person />
      <Card as="ul" className="mt-6">
        <NavRow to={THEME_PATH} title="Apariencia" detail={theme?.label} />
        <NavRow to={CATALOG_PATH} title="Cuentas y categorías" />
        <NavRow to={NOTIFICATIONS_PATH} title="Notificaciones" />
        <NavRow to={ASSISTANTS_PATH} title="Asistentes" value={<DisconnectedCount />} />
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
      <p className="mt-6 text-center text-sm text-muted-foreground">{release.line}</p>
      {sheet === SIGN_OUT && (
        <ConfirmSheet
          title="¿Cerrar sesión?"
          consequence={loss || "Para volver a entrar vas a necesitar tu correo y tu contraseña."}
          action={loss ? "Cerrar sesión y perderlo" : "Cerrar sesión"}
          onConfirm={() => closeThen(() => signOut.mutate())}
          onClose={close}
        />
      )}
    </Screen>
  );
}

/** Para no confundir los datos de prueba con los reales. */
function StagingBadge() {
  return (
    <span className="ml-1.5 flex h-7 shrink-0 items-center rounded-full bg-primary px-3 text-sm font-semibold text-card">
      Staging
    </span>
  );
}
