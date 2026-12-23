import { type Location, Outlet, ScrollRestoration } from "react-router";
import { PageContainer } from "@/shared/components/PageContainer";
import { isTab, TabBar } from "./TabBar.tsx";

/**
 * Una pestaña recuerda su desplazamiento se vuelva como se vuelva. En lo demás depende de la entrada del
 * historial: volver lo recupera y abrir algo nuevo empieza arriba.
 */
const scrollKey = ({ pathname, key }: Location) => (isTab(pathname) ? pathname : key);

/** Lo mismo sin pestañas, para un formulario: abajo va su botón de Guardar. */
export function FormLayout() {
  return (
    <>
      <PageContainer className="flex flex-col pb-[max(32px,env(safe-area-inset-bottom))]">
        <Outlet />
      </PageContainer>
      <ScrollRestoration getKey={scrollKey} />
    </>
  );
}

/** El armazón: contenido en una columna y las tres pestañas abajo. */
export function AppLayout() {
  return (
    <>
      <PageContainer className="pb-[calc(var(--tab-bar)+24px)]">
        <Outlet />
      </PageContainer>
      <TabBar />
      <ScrollRestoration getKey={scrollKey} />
    </>
  );
}
