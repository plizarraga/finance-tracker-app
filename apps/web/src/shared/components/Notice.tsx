import type { ReactNode } from "react";
import { PageContainer } from "./PageContainer.tsx";
import { Screen } from "./Screen.tsx";

/** Pantalla completa con un mensaje y una salida: sin conexión, error, dirección que no existe. */
export function Notice(props: { title: string; message: string; children: ReactNode }) {
  return (
    <PageContainer>
      <Screen title={props.title}>
        <p className="mt-3 mb-8 px-2 text-secondary-foreground">{props.message}</p>
        {props.children}
      </Screen>
    </PageContainer>
  );
}
