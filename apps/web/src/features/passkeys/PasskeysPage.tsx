import { browserSupportsWebAuthn } from "@simplewebauthn/browser";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { ApiError, errorMessage } from "@/core/http/client";
import { useLeave } from "@/features/auth/useLeave";
import { SETTINGS_PATH } from "@/features/settings/settings-path";
import { BackButton } from "@/shared/components/BackButton";
import { ConfirmSheet } from "@/shared/components/ConfirmSheet";
import { EmptyState } from "@/shared/components/EmptyState";
import { FormError } from "@/shared/components/FormError";
import { LoadError } from "@/shared/components/LoadError";
import { Loading } from "@/shared/components/Loading";
import { Screen } from "@/shared/components/Screen";
import { SkeletonRows } from "@/shared/components/SkeletonRows";
import { useSheet } from "@/shared/hooks/useSheet";
import { combineQueries } from "@/shared/utils/combine-queries";
import { createPasskey, deletePasskey } from "./api/passkey-actions.ts";
import { passkeysQuery } from "./api/passkeys.queries.ts";
import { PasskeyRows } from "./components/PasskeyRows.tsx";

/** La hoja que pide volver a entrar: el servidor solo deja crear con una sesión reciente. */
const SIGN_IN_AGAIN = "sign-in-again";
const isNotRecent = (error: unknown) =>
  error instanceof ApiError && error.code === "session_not_fresh";

/** Las passkeys: verlas, crear una o eliminarla. Desde la primera, la contraseña sola ya no abre la app (ADR 0015). */
export function PasskeysPage() {
  return (
    <Screen title="Passkeys" back={<BackButton fallback={SETTINGS_PATH} />}>
      <Passkeys />
    </Screen>
  );
}

function Passkeys() {
  const query = useQuery(passkeysQuery);
  const { error: loadError, ...retry } = combineQueries([query]);
  const queryClient = useQueryClient();
  const { sheet, open, close, closeThen } = useSheet();
  const { signOut, loss, action } = useLeave();
  // También si falló: pudo quedar hecho sin que llegara la respuesta, o cambiar en otro dispositivo.
  const onSettled = () => queryClient.invalidateQueries({ queryKey: passkeysQuery.queryKey });
  const remove = useMutation({ mutationFn: deletePasskey, onSettled });
  const create = useMutation({
    mutationFn: createPasskey,
    onError: (error) => isNotRecent(error) && open(SIGN_IN_AGAIN),
    onSettled,
  });
  // `isPending` llega hasta el siguiente pintado: dos toques seguidos pedirían dos.
  const isCreating = useRef(false);

  function startCreating() {
    if (isCreating.current) return;
    isCreating.current = true;
    remove.reset();
    create.mutate(undefined, { onSettled: () => void (isCreating.current = false) });
  }
  function startRemoving(id: string) {
    create.reset();
    remove.mutate(id);
  }

  if (loadError) return <LoadError error={loadError} {...retry} />;
  if (!query.data) {
    return (
      <Loading label="Cargando passkeys" className="mt-6">
        <SkeletonRows count={2} detail />
      </Loading>
    );
  }
  const error = isNotRecent(create.error) ? signOut.error : (create.error ?? remove.error);
  const signInAgain = "Cierra sesión, entra y regresa aquí.";
  return (
    <>
      {query.data.length === 0 ? (
        <EmptyState title="Aún no hay passkeys">
          Con una entras con Face ID, tu huella o el código de tu dispositivo. Al crear la primera,
          tu contraseña sola deja de abrir la app.
        </EmptyState>
      ) : (
        <>
          <p className="mt-4 px-2 text-pretty text-secondary-foreground">
            Entras con Face ID, tu huella o el código de tu dispositivo. Tu contraseña sola ya no
            abre la app.
          </p>
          <PasskeyRows
            passkeys={query.data}
            removing={remove.isPending ? remove.variables : undefined}
            onRemove={startRemoving}
          />
        </>
      )}
      {browserSupportsWebAuthn() ? (
        <Button
          type="button"
          variant="primary"
          className="mt-4"
          disabled={create.isPending || signOut.isPending}
          onClick={startCreating}
        >
          {signOut.isPending ? "Cerrando sesión…" : create.isPending ? "Creando…" : "Nueva passkey"}
        </Button>
      ) : (
        <p className="mt-4 px-2 text-sm text-muted-foreground">
          Este navegador no puede crear passkeys.
        </p>
      )}
      {error && <FormError message={errorMessage(error)} />}
      {sheet === SIGN_IN_AGAIN && (
        <ConfirmSheet
          title="Vuelve a entrar para crear una passkey"
          consequence={`Por seguridad, solo se crean en las primeras 24 horas de tu sesión. ${loss ? `${signInAgain} ${loss}` : signInAgain}`}
          action={action}
          onConfirm={() => closeThen(() => signOut.mutate())}
          onClose={close}
        />
      )}
    </>
  );
}
