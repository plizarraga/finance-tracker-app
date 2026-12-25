import { browserSupportsWebAuthn } from "@simplewebauthn/browser";
import type { Credentials } from "contract";
import { useLayoutEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { ApiError } from "@/core/http/client";
import { unsentAtLogin } from "@/features/templates/outbox/queue-phrases";
import { useOutbox } from "@/features/templates/outbox/useOutbox";
import { PageContainer } from "@/shared/components/PageContainer";
import { ScreenTitle } from "@/shared/components/ScreenTitle";
import { useFormAction } from "@/shared/hooks/useFormAction";
import { usePasskeySignIn, useSignIn } from "../api/session.queries.ts";
import { usePasswordView } from "../usePasswordView.ts";
import { LoginCover } from "./components/LoginCover.tsx";
import { PasswordForm } from "./components/PasswordForm.tsx";

/** El de la API manda a la passkey, que no se puede usar aquí. */
const NEEDS_ANOTHER_BROWSER =
  "Ahora entras con passkey y este navegador no puede usarlas. Abre la app en otro.";
const needsPasskey = (error: unknown) =>
  error instanceof ApiError && error.code === "passkey_required";

/**
 * Si el navegador admite passkeys, abre en la portada y la contraseña queda a un toque. Siempre se ofrece: sin sesión no
 * se puede saber si la cuenta tiene passkeys, porque decirlo se lo diría a cualquiera (ADR 0015).
 */
export function LoginPage() {
  const signIn = useSignIn();
  const passkeySignIn = usePasskeySignIn();
  const unsent = unsentAtLogin(useOutbox());
  const form = useForm<Credentials>({ defaultValues: { email: "", password: "" } });
  // Al entrar no hay a dónde ir desde aquí: `PublicOnly` ve la sesión y lleva a su pantalla.
  const { isPending, run } = useFormAction({ form });
  const [isWithPasskey, setIsWithPasskey] = useState(false);
  /** Va de la contraseña a la portada sin que la persona lo pidiera: el error se dice allá. */
  const [isReturning, setIsReturning] = useState(false);
  const passwordView = usePasswordView();
  const heading = useRef<HTMLHeadingElement>(null);

  const hasPasskeys = browserSupportsWebAuthn();
  const isPassword = !hasPasskeys || passwordView.isOpen;
  const title = hasPasskeys ? "Entra con tu contraseña" : "Inicia sesión";
  const serverMessage = form.formState.errors.root?.server?.message;
  const message =
    serverMessage && !hasPasskeys && needsPasskey(signIn.error)
      ? NEEDS_ANOTHER_BROWSER
      : serverMessage;

  const shown = useRef(isPassword);
  // Antes de pintar: el error de una vista no alcanza a verse en la otra.
  useLayoutEffect(() => {
    if (shown.current === isPassword) return;
    shown.current = isPassword;
    if (!isReturning) form.clearErrors();
    setIsReturning(false);
    if (isPassword) form.setFocus("email");
    else heading.current?.focus();
  }, [isPassword, isReturning, form]);

  function enterWithPasskey() {
    setIsWithPasskey(true);
    run(() => passkeySignIn.mutateAsync());
    setIsReturning(passwordView.close());
  }
  function enterWithPassword(credentials: Credentials) {
    setIsWithPasskey(false);
    run(async () => {
      try {
        await signIn.mutateAsync(credentials);
      } catch (error) {
        if (needsPasskey(error)) {
          form.resetField("password");
          setIsReturning(hasPasskeys && passwordView.close());
        }
        throw error;
      }
    });
  }

  return (
    <PageContainer className="flex flex-col pb-[max(32px,env(safe-area-inset-bottom))] md:pt-[max(24px,22.2dvh)]">
      {isPassword ? (
        <>
          <title>{`${title} · Finanzas`}</title>
          <ScreenTitle className="px-2">{title}</ScreenTitle>
          {!hasPasskeys && unsent && (
            <p className="mt-3 px-2 text-pretty text-secondary-foreground">{unsent}</p>
          )}
          <PasswordForm
            form={form}
            error={isReturning ? undefined : message}
            isPending={isPending}
            isEntering={isPending && !isWithPasskey}
            onSubmit={enterWithPassword}
            onPasskey={hasPasskeys ? enterWithPasskey : undefined}
          />
        </>
      ) : (
        <LoginCover
          unsent={unsent}
          error={message}
          isPending={isPending}
          headingRef={heading}
          onPasskey={enterWithPasskey}
          onPassword={passwordView.open}
        />
      )}
    </PageContainer>
  );
}
