import { browserSupportsWebAuthn } from "@simplewebauthn/browser";
import type { Credentials } from "contract";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/core/http/client";
import { unsentAtLogin } from "@/features/templates/outbox/queue-phrases";
import { useOutbox } from "@/features/templates/outbox/useOutbox";
import { FormError } from "@/shared/components/FormError";
import { PageContainer } from "@/shared/components/PageContainer";
import { Screen } from "@/shared/components/Screen";
import { useFormAction } from "@/shared/hooks/useFormAction";
import { usePasskeySignIn, useSignIn } from "../api/session.queries.ts";

/** Con `noValidate` el navegador ya no revisa el correo. Si existe o no, lo dice la API. */
function emailProblem(email: string) {
  if (!email) return "Escribe tu correo.";
  return /^\S+@\S+$/.test(email) || "Revisa tu correo.";
}

/** El de la API manda al botón de arriba, que no está si el navegador no admite passkeys. */
const NEEDS_ANOTHER_BROWSER =
  "Tu cuenta entra con passkey y este navegador no puede usarlas. Abre la app en otro.";
const needsPasskey = (error: unknown) =>
  error instanceof ApiError && error.code === "passkey_required";

export function LoginPage() {
  const signIn = useSignIn();
  const passkeySignIn = usePasskeySignIn();
  const unsent = unsentAtLogin(useOutbox());
  const form = useForm<Credentials>({ defaultValues: { email: "", password: "" } });
  const { errors } = form.formState;
  // Al entrar no hay a dónde ir desde aquí: `PublicOnly` ve la sesión y lleva a su pantalla.
  const { isPending, run } = useFormAction({ form });
  // Las dos formas de entrar comparten la acción: solo cambia junto a qué botón se dice cómo va.
  const [isWithPasskey, setIsWithPasskey] = useState(false);
  const hasPasskeys = browserSupportsWebAuthn();
  const message = errors.root?.server?.message;
  const error =
    message && !hasPasskeys && needsPasskey(signIn.error) ? NEEDS_ANOTHER_BROWSER : message;

  function enterWithPasskey() {
    setIsWithPasskey(true);
    run(() => passkeySignIn.mutateAsync());
  }
  function enterWithPassword(credentials: Credentials) {
    setIsWithPasskey(false);
    run(() => signIn.mutateAsync(credentials));
  }

  return (
    <PageContainer className="pb-[max(24px,env(safe-area-inset-bottom))]">
      <Screen title="Inicia sesión">
        {unsent && <p className="mt-3 px-2 text-pretty text-secondary-foreground">{unsent}</p>}
        {hasPasskeys && (
          <>
            <Button
              type="button"
              variant="primary"
              className="mt-6"
              disabled={isPending}
              onClick={enterWithPasskey}
            >
              {isPending && isWithPasskey ? "Entrando…" : "Entrar con passkey"}
            </Button>
            <FormError message={isWithPasskey ? error : undefined} />
            <h2 className="mb-4 px-2 text-lg leading-tight font-semibold text-heading">
              O con tu contraseña
            </h2>
          </>
        )}
        <form
          noValidate
          onSubmit={form.handleSubmit(enterWithPassword)}
          className={hasPasskeys ? undefined : "mt-6"}
        >
          <div className="mb-4">
            <Label htmlFor="email" className="pl-2">
              Correo
            </Label>
            <Input
              {...form.register("email", { validate: emailProblem })}
              id="email"
              type="email"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
              aria-invalid={errors.email ? true : undefined}
              aria-describedby={errors.email && "email-error"}
              className="mt-2"
            />
            <FieldError id="email-error" message={errors.email?.message} />
          </div>
          <Label htmlFor="password" className="pl-2">
            Contraseña
          </Label>
          <Input
            {...form.register("password", {
              validate: (password) => !!password || "Escribe tu contraseña.",
            })}
            id="password"
            type="password"
            autoComplete="current-password"
            required
            aria-invalid={errors.password ? true : undefined}
            aria-describedby={errors.password && "password-error"}
            className="mt-2"
          />
          <FieldError id="password-error" message={errors.password?.message} />
          <FormError message={isWithPasskey ? undefined : error} />
          <Button
            type="submit"
            variant={hasPasskeys ? "outline" : "primary"}
            className="w-full"
            disabled={isPending}
          >
            {isPending && !isWithPasskey ? "Entrando…" : "Entrar"}
          </Button>
        </form>
      </Screen>
    </PageContainer>
  );
}

function FieldError({ id, message }: { id: string; message: string | undefined }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="mt-2 px-2 text-sm text-destructive">
      {message}
    </p>
  );
}
