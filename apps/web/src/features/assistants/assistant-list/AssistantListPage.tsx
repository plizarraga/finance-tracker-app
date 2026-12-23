import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { SETTINGS_PATH } from "@/features/settings/settings-path";
import { BackButton } from "@/shared/components/BackButton";
import { Card } from "@/shared/components/Card";
import { EmptyState } from "@/shared/components/EmptyState";
import { LoadError } from "@/shared/components/LoadError";
import { Loading } from "@/shared/components/Loading";
import { NavRow } from "@/shared/components/NavRow";
import { Screen } from "@/shared/components/Screen";
import { SkeletonRows } from "@/shared/components/SkeletonRows";
import { combineQueries } from "@/shared/utils/combine-queries";
import { assistantsQuery } from "../api/assistants.queries.ts";
import { CHANGES_PATH, CONNECT_PATH } from "../assistant-paths.ts";
import { AssistantRows } from "./components/AssistantRows.tsx";

/** Los asistentes conectados y si cada uno puede registrar. */
export function AssistantListPage() {
  return (
    <Screen title="Asistentes" back={<BackButton fallback={SETTINGS_PATH} />}>
      <Assistants />
    </Screen>
  );
}

function Assistants() {
  const query = useQuery(assistantsQuery);
  const { error, ...retry } = combineQueries([query]);

  if (error) return <LoadError error={error} {...retry} />;
  if (!query.data) {
    return (
      <Loading label="Cargando asistentes" className="mt-6">
        <SkeletonRows count={2} detail />
      </Loading>
    );
  }
  const isAnyConnected = query.data.some(({ revokedAt }) => revokedAt === null);
  const hasHistory = query.data.length > 0;
  return (
    <>
      {isAnyConnected ? (
        <p className="mt-4 px-2 text-secondary-foreground">
          Los conectados pueden consultar. Enciende a los que también pueden registrar.
        </p>
      ) : (
        <EmptyState title={hasHistory ? "No hay asistentes conectados" : "Aún no hay asistentes"}>
          Conecta Claude, n8n u otro asistente para preguntarle por tus cuentas y, si se lo
          permites, registrar con él.
        </EmptyState>
      )}
      <AssistantRows assistants={query.data} />
      <Button asChild variant="primary" className="mt-4">
        <Link to={CONNECT_PATH}>{isAnyConnected ? "Conectar otro" : "Conectar un asistente"}</Link>
      </Button>
      {hasHistory && (
        <Card as="ul" className="mt-6">
          <NavRow to={CHANGES_PATH} title="Lo que han hecho" />
        </Card>
      )}
    </>
  );
}
