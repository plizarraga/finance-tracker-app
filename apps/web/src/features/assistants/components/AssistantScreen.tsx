import { useQuery } from "@tanstack/react-query";
import type { Assistant } from "contract";
import type { ReactNode } from "react";
import { BackButton } from "@/shared/components/BackButton";
import { EmptyState } from "@/shared/components/EmptyState";
import { FormSkeleton } from "@/shared/components/FormSkeleton";
import { LoadError } from "@/shared/components/LoadError";
import { Screen } from "@/shared/components/Screen";
import { combineQueries } from "@/shared/utils/combine-queries";
import { assistantsQuery } from "../api/assistants.queries.ts";

type Props = {
  id: string;
  /** Sin él, el título es el nombre del asistente. */
  title?: string;
  fallback: string;
  isClose?: boolean;
  children: (assistant: Assistant) => ReactNode;
};

/** La pantalla de un asistente, o por qué no se puede ver: no cargó o no existe. */
export function AssistantScreen({ id, title, fallback, isClose = false, children }: Props) {
  const query = useQuery(assistantsQuery);
  const { error, ...retry } = combineQueries([query]);
  const assistant = query.data?.find((one) => one.id === id);

  function content() {
    if (error) return <LoadError error={error} {...retry} />;
    if (!query.data) return <FormSkeleton label="Cargando el asistente" rows={3} />;
    if (assistant) return children(assistant);
    return (
      <EmptyState title="Este asistente no existe">Vuelve a la lista para elegir otro.</EmptyState>
    );
  }

  return (
    <Screen
      title={title ?? assistant?.name ?? "Asistente"}
      back={<BackButton fallback={fallback} isClose={isClose} />}
    >
      {content()}
    </Screen>
  );
}
