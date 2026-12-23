import { useQuery } from "@tanstack/react-query";
import { useParams } from "react-router";
import { BackButton } from "@/shared/components/BackButton";
import { Card } from "@/shared/components/Card";
import { EmptyState } from "@/shared/components/EmptyState";
import { FormSkeleton } from "@/shared/components/FormSkeleton";
import { LoadError } from "@/shared/components/LoadError";
import { NavRow } from "@/shared/components/NavRow";
import { Screen } from "@/shared/components/Screen";
import { combineQueries } from "@/shared/utils/combine-queries";
import { assistantsQuery } from "../api/assistants.queries.ts";
import { assistantChangesPath, ASSISTANTS_PATH } from "../assistant-paths.ts";
import { AssistantForm } from "./components/AssistantForm.tsx";

/** Un asistente: su nombre, cuándo entró por última vez, lo que ha hecho y desconectarlo. */
export function AssistantPage() {
  const { id = "" } = useParams();
  const query = useQuery(assistantsQuery);
  const { error, ...retry } = combineQueries([query]);
  const assistant = query.data?.find((one) => one.id === id);

  function content() {
    if (error) return <LoadError error={error} {...retry} />;
    if (!query.data) return <FormSkeleton label="Cargando el asistente" rows={3} />;
    if (!assistant) {
      return (
        <EmptyState title="Este asistente no existe">
          Vuelve a la lista para elegir otro.
        </EmptyState>
      );
    }
    if (assistant.revokedAt === null) return <AssistantForm key={id} assistant={assistant} />;
    return (
      <>
        <EmptyState title="Este asistente ya está desconectado">
          Ya no puede entrar. Lo que registró se queda.
        </EmptyState>
        <Card as="ul" className="mt-6">
          <NavRow to={assistantChangesPath(id)} title="Lo que ha hecho" />
        </Card>
      </>
    );
  }

  return (
    <Screen title={assistant?.name ?? "Asistente"} back={<BackButton fallback={ASSISTANTS_PATH} />}>
      {content()}
    </Screen>
  );
}
