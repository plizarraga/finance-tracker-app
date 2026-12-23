import type { ReactNode } from "react";
import { Screen } from "./Screen.tsx";

/** Pantalla completa con un mensaje y una salida: sin conexión, error, dirección que no existe. */
export function Notice(props: { title: string; message: string; children: ReactNode }) {
  return (
    <main className="mx-auto min-h-dvh max-w-[480px] px-6 pt-[max(24px,env(safe-area-inset-top))]">
      <Screen title={props.title}>
        <p className="mt-3 mb-8 text-secondary-foreground">{props.message}</p>
        {props.children}
      </Screen>
    </main>
  );
}
