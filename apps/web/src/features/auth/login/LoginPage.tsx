import type { FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errorMessage } from "@/core/http/client";
import { FormError } from "@/shared/components/FormError";
import { PageContainer } from "@/shared/components/PageContainer";
import { Screen } from "@/shared/components/Screen";
import { useSignIn } from "../api/session.queries.ts";

export function LoginPage() {
  const signIn = useSignIn();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    signIn.mutate({ email: form.get("email") as string, password: form.get("password") as string });
  }

  return (
    <PageContainer className="pb-[max(24px,env(safe-area-inset-bottom))]">
      <Screen title="Inicia sesión">
        <form onSubmit={submit} className="mt-8">
          <Label htmlFor="email">Correo</Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            required
            className="mt-2 mb-5"
          />
          <Label htmlFor="password">Contraseña</Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            className="mt-2"
          />
          <FormError message={signIn.error ? errorMessage(signIn.error) : undefined} />
          <Button type="submit" variant="primary" disabled={signIn.isPending}>
            {signIn.isPending ? "Entrando…" : "Entrar"}
          </Button>
        </form>
      </Screen>
    </PageContainer>
  );
}
