import { Outlet, ScrollRestoration } from "react-router";
import { TabBar } from "./TabBar.tsx";

/** El armazón: contenido en una columna y las tres pestañas abajo. */
export function AppLayout() {
  return (
    <>
      <main className="mx-auto min-h-dvh max-w-[480px] px-6 pt-[max(24px,env(safe-area-inset-top))] pb-[calc(var(--tab-bar)+24px)]">
        <Outlet />
      </main>
      <TabBar />
      <ScrollRestoration />
    </>
  );
}
