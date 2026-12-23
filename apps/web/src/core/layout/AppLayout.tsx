import { Outlet, ScrollRestoration } from "react-router";
import { PageContainer } from "@/shared/components/PageContainer";
import { TabBar } from "./TabBar.tsx";

/** El armazón: contenido en una columna y las tres pestañas abajo. */
export function AppLayout() {
  return (
    <>
      <PageContainer className="pb-[calc(var(--tab-bar)+24px)]">
        <Outlet />
      </PageContainer>
      <TabBar />
      <ScrollRestoration />
    </>
  );
}
