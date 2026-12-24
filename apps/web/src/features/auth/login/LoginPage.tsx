import type { Credentials } from "contract";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { unsentAtLogin } from "@/features/templates/outbox/queue-phrases";
import { useOutbox } from "@/features/templates/outbox/useOutbox";
import { FormError } from "@/shared/components/FormError";
import { PageContainer } from "@/shared/components/PageContainer";
import { Screen } from "@/shared/components/Screen";
import { useFormAction } from "@/shared/hooks/useFormAction";
import { useSignIn } from "../api/session.queries.ts";

/** Con `noValidate` el navegador ya no revisa el correo. Si existe o no, lo dice la API. */
function emailProblem(email: string) {
  if (!email) return "Escribe tu correo.";
  return /^\S+@\S+$/.test(email) || "Revisa tu correo.";
}

export function LoginPage() {
  const signIn = useSignIn();
  const unsent = unsentAtLogin(useOutbox());
  const form = useForm<Credentials>({ defaultValues: { email: "", password: "" } });
  const { errors } = form.formState;
  // Al entrar no hay a dónde ir desde aquí: `PublicOnly` ve la sesión y lleva a su pantalla.
  const { isPending, run } = useFormAction({ form });

  return (
    <PageContainer className="pb-[max(24px,env(safe-area-inset-bottom))]">
      <Screen title="Inicia sesión">
        {unsent && <p className="mt-3 px-2 text-pretty text-secondary-foreground">{unsent}</p>}
        <form
          noValidate
          onSubmit={form.handleSubmit((credentials) => run(() => signIn.mutateAsync(credentials)))}
          className="mt-6"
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
          <FormError message={errors.root?.server?.message} />
          <Button type="submit" variant="primary" disabled={isPending}>
            {isPending ? "Entrando…" : "Entrar"}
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
