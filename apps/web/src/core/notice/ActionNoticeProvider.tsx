import {
  createContext,
  type ReactNode,
  useContext,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
} from "react";
import { type ActionNotice, createActionNotice } from "./action-notice.ts";

const ActionNoticeContext = createContext<ActionNotice | undefined>(undefined);

/** Un solo aviso para toda la app: sobrevive al cambio de pantalla de quien lo empezó. */
export function ActionNoticeProvider({ children }: { children: ReactNode }) {
  const [notice] = useState(createActionNotice);
  return <ActionNoticeContext value={notice}>{children}</ActionNoticeContext>;
}

export function useActionNotice(): ActionNotice {
  const notice = useContext(ActionNoticeContext);
  if (!notice) throw new Error("Falta <ActionNoticeProvider>");
  return notice;
}

export function useNoticeState() {
  const notice = useActionNotice();
  return useSyncExternalStore(notice.subscribe, notice.getState);
}

/** Le dice al aviso en qué pantalla se está; sin nombre, en una que no lo enseña. */
export function useNoticeScreen(screen?: string) {
  const notice = useActionNotice();
  useLayoutEffect(() => notice.enter(screen), [notice, screen]);
}
