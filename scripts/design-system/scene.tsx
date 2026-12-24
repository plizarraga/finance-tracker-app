import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from "react";
import { ApiError } from "@/core/http/client";
import { ActionNoticeProvider, useActionNotice } from "@/core/notice/ActionNoticeProvider";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/** Lo que en la app sale de la sesión, del historial y de la API, y aquí se pone a mano. */
type Device = "phone" | "desktop";
type Entry = { pathname: string; search: string; state: unknown; key: string };
type SceneValue = {
  entries: Entry[];
  userName: string | undefined;
  photo: string | undefined;
  dueCount: number;
  device: Device | undefined;
  go: (
    to: string | number | { pathname?: string; search?: string },
    options?: { state?: unknown; replace?: boolean },
  ) => void;
};

let keys = 0;
const entryAt = (path: string, state: unknown = null): Entry => {
  const [pathname = "/", search = ""] = path.split("?");
  return { pathname, search: search && `?${search}`, state, key: `k${keys++}` };
};
const FALLBACK: SceneValue = {
  entries: [entryAt("/registrar")],
  userName: "Ana Ruiz",
  photo: undefined,
  dueCount: 0,
  device: undefined,
  go: () => {},
};
const SceneContext = createContext<SceneValue>(FALLBACK);
export const useScene = () => useContext(SceneContext);

const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

type NoticeProps = { state: "running" | "done" | "failed" | "rejected"; message: string };

/** Pone el aviso en uno de sus momentos con el almacén de verdad: «Reintentar» y «Deshacer» funcionan. */
function NoticeDriver({ state, message }: NoticeProps) {
  const notice = useActionNotice();
  useEffect(() => {
    let isFirst = true;
    notice.start({
      key: `${state}:${message}`,
      running: state === "running" ? message : "Registrando…",
      done: state === "done" ? message : "Listo.",
      failed: message,
      undo: () => new Promise((done) => setTimeout(done, 900)),
      run: () => {
        if (state === "running") return new Promise(() => {});
        const fails = isFirst && state !== "done";
        isFirst = false;
        if (!fails) return Promise.resolve();
        return Promise.reject(
          state === "failed"
            ? new Error("sin conexión")
            : new ApiError(409, { error: { code: "conflict", message } }),
        );
      },
    });
  }, [notice, state, message]);
  return null;
}

type Props = {
  path?: string;
  userName?: string;
  photo?: string;
  dueCount?: number;
  device?: Device;
  noticeState?: NoticeProps["state"];
  noticeMessage?: string;
  children?: ReactNode;
};

export function Scene(props: Props) {
  const {
    path = "/registrar",
    userName = "Ana Ruiz",
    photo,
    dueCount = 0,
    device,
    children,
  } = props;
  const { noticeState, noticeMessage = "" } = props;
  const [entries, setEntries] = useState(() => [entryAt(path)]);
  const value = useMemo<SceneValue>(
    () => ({
      entries,
      userName,
      photo,
      dueCount: Number(dueCount),
      device,
      go: (to, options = {}) =>
        setEntries((now) => {
          if (typeof to === "number")
            return now.length + to > 0 ? now.slice(0, now.length + to) : now;
          const last = now[now.length - 1]!;
          const next =
            typeof to === "string"
              ? entryAt(to, options.state)
              : {
                  ...entryAt(to.pathname ?? last.pathname, options.state),
                  search: to.search ?? "",
                };
          return options.replace ? [...now.slice(0, -1), next] : [...now, next];
        }),
    }),
    [entries, userName, photo, dueCount, device],
  );
  return (
    <QueryClientProvider client={client}>
      <SceneContext value={value}>
        <ActionNoticeProvider>
          {noticeState && <NoticeDriver state={noticeState} message={noticeMessage} />}
          {children}
        </ActionNoticeProvider>
      </SceneContext>
    </QueryClientProvider>
  );
}
