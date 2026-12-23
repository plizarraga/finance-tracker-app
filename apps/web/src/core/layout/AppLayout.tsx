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

/**
 * Una tarea que en la computadora usa el ancho de la pantalla. Cada una pone sus márgenes. Sin barra de
 * pestañas, el aviso baja hasta el borde.
 */
export function WideTaskLayout() {
  useNoticeScreen(useLocation().pathname);
  return (
    <div data-task className="[--tab-bar:env(safe-area-inset-bottom)]">
      <Outlet />
      <ActionNoticeBar />
    </div>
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
