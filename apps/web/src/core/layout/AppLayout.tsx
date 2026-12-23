import { Outlet, useLocation } from "react-router";
import { ActionNoticeBar } from "@/core/notice/ActionNoticeBar";
import { useNoticeScreen } from "@/core/notice/ActionNoticeProvider";
import { PageContainer } from "@/shared/components/PageContainer";
import { useIsDesktop } from "@/shared/hooks/useMediaQuery";
import { TabBar } from "./TabBar.tsx";
import { TopBar } from "./TopBar.tsx";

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

/**
 * El armazón: contenido en una columna y las tres pestañas abajo. En la computadora la barra va arriba, y una pantalla
 * que necesita más ancho lo pide con `data-width`.
 */
export function AppLayout() {
  useNoticeScreen(useLocation().pathname);
  const isDesktop = useIsDesktop();
  return (
    <>
      {isDesktop && <TopBar />}
      <PageContainer className="min-h-[calc(100dvh-var(--top-bar))] pb-[calc(var(--tab-bar)+var(--bottom-bar)+24px)] has-data-[width=month]:max-w-[752px] has-data-[width=table]:max-w-[1072px]">
        <Outlet />
      </PageContainer>
      <ActionNoticeBar />
      {!isDesktop && <TabBar />}
    </>
  );
}
