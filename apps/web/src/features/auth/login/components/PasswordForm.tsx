import type { Credentials } from "contract";
import { KeyRound } from "lucide-react";
import type { UseFormReturn } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FormError } from "@/shared/components/FormError";

/** Con `noValidate` el navegador ya no revisa el correo. Si existe o no, lo dice la API. */
function emailProblem(email: string) {
  if (!email) return "Escribe tu correo.";
  return /^\S+@\S+$/.test(email) || "Revisa tu correo.";
}

type Props = {
  form: UseFormReturn<Credentials>;
  error: string | undefined;
  /** Ya se está entrando, de la forma que sea. */
  isPending: boolean;
  /** Se está entrando con esta contraseña. */
  isEntering: boolean;
  onSubmit: (credentials: Credentials) => void;
  /** Sin él no se ofrece la passkey. */
  onPasskey?: () => void;
};

export function PasswordForm(props: Props) {
  const { form, error, isPending, isEntering, onSubmit, onPasskey } = props;
  const { errors } = form.formState;
  return (
    <form noValidate onSubmit={form.handleSubmit(onSubmit)} className="mt-6">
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
      <FormError message={error} />
      <Button type="submit" variant="primary" disabled={isPending}>
        {isEntering ? "Entrando…" : "Entrar"}
      </Button>
      {onPasskey && (
        <Button
          type="button"
          variant="text"
          className="mt-2 w-full"
          disabled={isPending}
          onClick={onPasskey}
        >
          <KeyRound aria-hidden className="size-[22px]" strokeWidth={1.8} />
          Entrar con passkey
        </Button>
      )}
    </form>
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
