import { Navigate, type RouteObject } from "react-router";
import { REGISTER_PATH } from "@/core/config/paths";
import { AppLayout } from "@/core/layout/AppLayout";
import { PublicOnly, RequireSession } from "@/features/auth/components/SessionGate";
import { SETTINGS_PATH } from "@/features/settings/settings-path";
import { NotFoundPage } from "./NotFoundPage.tsx";
import { RouteError } from "./RouteError.tsx";

export const routes: RouteObject[] = [
  {
    ErrorBoundary: RouteError,
    // Mientras baja la primera pantalla no se pinta nada: dura menos que un parpadeo.
    HydrateFallback: () => null,
    children: [
      {
        Component: PublicOnly,
        children: [
          {
            path: "login",
            lazy: async () => ({
              Component: (await import("@/features/auth/login/LoginPage")).LoginPage,
            }),
          },
        ],
      },
      {
        Component: RequireSession,
        children: [
          {
            Component: AppLayout,
            children: [
              { index: true, element: <Navigate to={REGISTER_PATH} replace /> },
              {
                path: REGISTER_PATH,
                lazy: async () => ({
                  Component: (await import("@/features/movements/register/RegisterPage"))
                    .RegisterPage,
                }),
              },
              {
                path: "movimientos",
                lazy: async () => ({
                  Component: (await import("@/features/movements/movement-list/MovementListPage"))
                    .MovementListPage,
                }),
              },
              {
                path: "cuentas",
                lazy: async () => ({
                  Component: (await import("@/features/accounts/account-list/AccountListPage"))
                    .AccountListPage,
                }),
              },
              {
                path: SETTINGS_PATH,
                lazy: async () => ({
                  Component: (await import("@/features/settings/SettingsPage")).SettingsPage,
                }),
              },
            ],
          },
        ],
      },
      { path: "*", Component: NotFoundPage },
    ],
  },
];
