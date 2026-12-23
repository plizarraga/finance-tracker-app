import { Outlet, useLocation } from "react-router";
import { ActionNoticeBar } from "@/core/notice/ActionNoticeBar";
import { useNoticeScreen } from "@/core/notice/ActionNoticeProvider";
import { PageContainer } from "@/shared/components/PageContainer";
import { TabBar } from "./TabBar.tsx";

/** Lo mismo sin pestañas, para un formulario: abajo va su botón de Guardar. */
export function FormLayout() {
  useNoticeScreen();
  return (
    <PageContainer className="flex flex-col pb-[max(32px,env(safe-area-inset-bottom))]">
      {/* `UpdateNotice` se esconde mientras está: taparía el botón de abajo. */}
      <div data-task className="contents">
        <Outlet />
      </div>
    </PageContainer>
  );
}

/** El armazón: contenido en una columna y las tres pestañas abajo. */
export function AppLayout() {
  useNoticeScreen(useLocation().pathname);
  return (
    <>
      <PageContainer className="pb-[calc(var(--tab-bar)+var(--bottom-bar)+24px)]">
        <Outlet />
      </PageContainer>
      <ActionNoticeBar />
      <TabBar />
    </>
  );
}
