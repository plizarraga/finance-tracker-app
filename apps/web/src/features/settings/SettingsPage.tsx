import { ASSISTANTS_PATH } from "@/features/assistants/assistant-paths";
import { DisconnectedCount } from "@/features/assistants/components/DisconnectedCount";
import { Skeleton } from "@/components/ui/skeleton";
import { errorMessage } from "@/core/http/client";
import { useSignOut, useUserName } from "@/features/auth/api/session.queries";
import { UserCircle } from "@/features/auth/components/UserCircle";
import { lossOnSignOut } from "@/features/templates/outbox/queue-phrases";
import { useOutbox } from "@/features/templates/outbox/useOutbox";
import { Card } from "@/shared/components/Card";
import { ConfirmSheet } from "@/shared/components/ConfirmSheet";
import { FormError } from "@/shared/components/FormError";
import { NavRow } from "@/shared/components/NavRow";
import { Screen } from "@/shared/components/Screen";
import { useSheet } from "@/shared/hooks/useSheet";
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
  return (
    <Screen title="Preferencias">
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

/** De quién es la sesión. Su nombre tiene su lugar desde antes de llegar, para que las filas no se muevan. */
function Person() {
  const name = useUserName();
  return (
    <div className="flex flex-col items-center gap-3 pt-4">
      <UserCircle size="page" />
      {name === undefined ? (
        <Skeleton className="h-7 w-36" />
      ) : (
        <p className="min-h-7 max-w-full px-2 text-center text-xl leading-7 font-semibold text-heading wrap-anywhere">
          {name}
        </p>
      )}
    </div>
  );
}
