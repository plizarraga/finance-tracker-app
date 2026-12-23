import { useQuery } from "@tanstack/react-query";
import { NOTIFICATION_KINDS } from "contract";
import { SETTINGS_PATH } from "@/features/settings/settings-path";
import { BackButton } from "@/shared/components/BackButton";
import { Card } from "@/shared/components/Card";
import { LoadError } from "@/shared/components/LoadError";
import { Loading } from "@/shared/components/Loading";
import { Screen } from "@/shared/components/Screen";
import { Section } from "@/shared/components/Section";
import { SkeletonRows } from "@/shared/components/SkeletonRows";
import { combineQueries } from "@/shared/utils/combine-queries";
import { deviceKeyQuery, notificationsQuery } from "./api/notifications.queries.ts";
import { DeviceCard } from "./components/DeviceCard.tsx";
import { PreferenceRow } from "./components/PreferenceRow.tsx";

export function NotificationsPage() {
  return (
    <Screen title="Notificaciones" back={<BackButton fallback={SETTINGS_PATH} />}>
      <Settings />
    </Screen>
  );
}

function Settings() {
  const query = useQuery(notificationsQuery);
  const deviceKey = useQuery(deviceKeyQuery);
  const { error, ...retry } = combineQueries([query]);

  if (error) return <LoadError error={error} {...retry} />;
  if (!query.data || deviceKey.data === undefined)
    return (
      <Loading label="Cargando tus avisos">
        <SkeletonRows className="mt-3" count={1} detail amount={false} />
        <SkeletonRows className="mt-14" count={4} detail amount={false} />
      </Loading>
    );
  const { publicKey, deviceActive, preferences } = query.data;
  if (!publicKey)
    return (
      <Card className="mt-3">
        <p className="py-4 text-secondary-foreground">
          Los avisos no están disponibles por ahora. Vuelve a intentar más tarde.
        </p>
      </Card>
    );
  return (
    <>
      <DeviceCard
        publicKey={publicKey}
        deviceActive={deviceActive}
        isSubscribed={deviceKey.data === publicKey}
      />
      <Section title="Qué avisos quieres">
        <p className="mb-3 px-2 text-sm text-muted-foreground">
          Valen en todos tus dispositivos con avisos. Los del día llegan a las 9:00.
        </p>
        <Card>
          {NOTIFICATION_KINDS.map((kind) => (
            <PreferenceRow key={kind} kind={kind} isOn={preferences[kind]} />
          ))}
        </Card>
        <p className="mt-3 px-2 text-sm text-muted-foreground">Nunca muestran montos.</p>
      </Section>
    </>
  );
}
