import { type Location, Outlet, ScrollRestoration } from "react-router";
import { ActionNoticeProvider } from "@/core/notice/ActionNoticeProvider";
import { isTab } from "./TabBar.tsx";

/**
 * Una pestaña recuerda su desplazamiento se vuelva como se vuelva. En lo demás depende de la entrada del
 * historial: volver lo recupera y abrir algo nuevo empieza arriba.
 */
const scrollKey = ({ pathname, key }: Location) => (isTab(pathname) ? pathname : key);

/** Lo que comparten todas las pantallas con sesión, con pestañas o sin ellas. */
export function SessionLayout() {
  return (
    <ActionNoticeProvider>
      <Outlet />
      <ScrollRestoration getKey={scrollKey} />
    </ActionNoticeProvider>
  );
}
