import { Navigate, type RouteObject } from "react-router";
import { MONTH_PATH, REGISTER_PATH } from "@/core/config/paths";
import { AppLayout, FormLayout, WideTaskLayout } from "@/core/layout/AppLayout";
import { ACCOUNTS_PATH, accountPath, NEW_ACCOUNT_PATH } from "@/features/accounts/account-paths";
import {
  assistantChangesPath,
  assistantPath,
  assistantTokenPath,
  ASSISTANTS_PATH,
  CHANGES_PATH,
  CONNECT_PATH,
} from "@/features/assistants/assistant-paths";
import { PASSKEYS_PATH } from "@/features/passkeys/passkeys-path";
import { CLOSING_ROUTE } from "@/features/closings/closing-paths";
import {
  cardLimitPath,
  cardPath,
  cardPaymentPath,
  cardPurchasesPath,
  cardStatementPath,
} from "@/features/cards/card-paths";
import { SessionLayout } from "@/core/layout/SessionLayout";
import { PublicOnly, RequireSession } from "@/features/auth/components/SessionGate";
import { categoryPath, NEW_CATEGORY_PATH } from "@/features/categories/category-paths";
import { withDesktopTable } from "@/features/movements/movement-search/desktop-table";
import { MOVEMENT_ROUTE, MOVEMENTS_PATH, SEARCH_PATH } from "@/features/movements/movement-paths";
import {
  CATALOG_PATH,
  NOTIFICATIONS_PATH,
  SETTINGS_PATH,
  THEME_PATH,
} from "@/features/settings/settings-path";
import {
  CAPTURE_ROUTE,
  NEW_TEMPLATE_PATH,
  BLANK_CAPTURE_PATH,
  TEMPLATE_ROUTE,
  TEMPLATES_PATH,
} from "@/features/templates/template-paths";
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
            Component: SessionLayout,
            children: [
              {
                Component: AppLayout,
                children: [
                  { index: true, element: <Navigate to={REGISTER_PATH} replace /> },
                  {
                    path: REGISTER_PATH,
                    lazy: async () => ({
                      Component: (await import("@/features/templates/register/RegisterPage"))
                        .RegisterPage,
                    }),
                  },
                  {
                    path: TEMPLATES_PATH,
                    lazy: async () => ({
                      Component: (
                        await import("@/features/templates/template-list/TemplateListPage")
                      ).TemplateListPage,
                    }),
                  },
                  {
                    path: MONTH_PATH,
                    lazy: async () => ({
                      Component: (await import("@/features/month-summary/MonthPage")).MonthPage,
                    }),
                  },
                  {
                    path: MOVEMENTS_PATH,
                    lazy: async () => ({
                      Component: withDesktopTable(
                        (await import("@/features/movements/movement-list/MovementListPage"))
                          .MovementListPage,
                      ),
                    }),
                  },
                  {
                    path: SEARCH_PATH,
                    lazy: async () => ({
                      Component: withDesktopTable(
                        (await import("@/features/movements/movement-search/MovementSearchPage"))
                          .MovementSearchPage,
                      ),
                    }),
                  },
                  {
                    path: ACCOUNTS_PATH,
                    lazy: async () => ({
                      Component: (await import("@/features/accounts/account-list/AccountListPage"))
                        .AccountListPage,
                    }),
                  },
                  {
                    path: cardPath(":id"),
                    lazy: async () => ({
                      Component: (await import("@/features/cards/card-detail/CardPage")).CardPage,
                    }),
                  },
                  {
                    path: SETTINGS_PATH,
                    lazy: async () => ({
                      Component: (await import("@/features/settings/SettingsPage")).SettingsPage,
                    }),
                  },
                  {
                    path: THEME_PATH,
                    lazy: async () => ({
                      Component: (await import("@/features/settings/theme/ThemePage")).ThemePage,
                    }),
                  },
                  {
                    path: NOTIFICATIONS_PATH,
                    lazy: async () => ({
                      Component: (await import("@/features/notifications/NotificationsPage"))
                        .NotificationsPage,
                    }),
                  },
                  {
                    path: CATALOG_PATH,
                    lazy: async () => ({
                      Component: (await import("@/features/settings/catalog/CatalogPage"))
                        .CatalogPage,
                    }),
                  },
                  {
                    path: PASSKEYS_PATH,
                    lazy: async () => ({
                      Component: (await import("@/features/passkeys/PasskeysPage")).PasskeysPage,
                    }),
                  },
                  {
                    path: ASSISTANTS_PATH,
                    lazy: async () => ({
                      Component: (
                        await import("@/features/assistants/assistant-list/AssistantListPage")
                      ).AssistantListPage,
                    }),
                  },
                  ...[CHANGES_PATH, assistantChangesPath(":id")].map((path) => ({
                    path,
                    lazy: async () => ({
                      Component: (await import("@/features/assistants/change-list/ChangeListPage"))
                        .ChangeListPage,
                    }),
                  })),
                ],
              },
              {
                Component: WideTaskLayout,
                children: [
                  {
                    path: CLOSING_ROUTE,
                    lazy: async () => ({
                      Component: (await import("@/features/closings/month-closing/ClosingPage"))
                        .ClosingPage,
                    }),
                  },
                ],
              },
              {
                Component: FormLayout,
                children: [
                  {
                    path: CAPTURE_ROUTE,
                    lazy: async () => ({
                      Component: (await import("@/features/templates/capture/CapturePage"))
                        .CapturePage,
                    }),
                  },
                  {
                    path: BLANK_CAPTURE_PATH,
                    lazy: async () => ({
                      Component: (await import("@/features/templates/capture/BlankCapturePage"))
                        .BlankCapturePage,
                    }),
                  },
                  ...[NEW_TEMPLATE_PATH, TEMPLATE_ROUTE].map((path) => ({
                    path,
                    lazy: async () => ({
                      Component: (
                        await import("@/features/templates/template-form/TemplateFormPage")
                      ).TemplateFormPage,
                    }),
                  })),
                  {
                    path: MOVEMENT_ROUTE,
                    lazy: async () => ({
                      Component: (await import("@/features/movements/movement-detail/MovementPage"))
                        .MovementPage,
                    }),
                  },
                  {
                    path: cardStatementPath(":id"),
                    lazy: async () => ({
                      Component: (
                        await import("@/features/cards/statement-capture/StatementCapturePage")
                      ).StatementCapturePage,
                    }),
                  },
                  {
                    path: cardPurchasesPath(":id"),
                    lazy: async () => ({
                      Component: (await import("@/features/cards/purchases/PurchasesPage"))
                        .PurchasesPage,
                    }),
                  },
                  {
                    path: cardPaymentPath(":id"),
                    lazy: async () => ({
                      Component: (await import("@/features/cards/payment/PaymentPage")).PaymentPage,
                    }),
                  },
                  {
                    path: cardLimitPath(":id"),
                    lazy: async () => ({
                      Component: (await import("@/features/cards/limit/LimitPage")).LimitPage,
                    }),
                  },
                  ...[NEW_ACCOUNT_PATH, accountPath(":id")].map((path) => ({
                    path,
                    lazy: async () => ({
                      Component: (await import("@/features/accounts/account-form/AccountFormPage"))
                        .AccountFormPage,
                    }),
                  })),
                  ...[NEW_CATEGORY_PATH, categoryPath(":id")].map((path) => ({
                    path,
                    lazy: async () => ({
                      Component: (
                        await import("@/features/categories/category-form/CategoryFormPage")
                      ).CategoryFormPage,
                    }),
                  })),
                  {
                    path: CONNECT_PATH,
                    lazy: async () => ({
                      Component: (await import("@/features/assistants/connect/ConnectPage"))
                        .ConnectPage,
                    }),
                  },
                  {
                    path: assistantTokenPath(":id"),
                    lazy: async () => ({
                      Component: (
                        await import("@/features/assistants/change-token/ChangeTokenPage")
                      ).ChangeTokenPage,
                    }),
                  },
                  {
                    path: assistantPath(":id"),
                    lazy: async () => ({
                      Component: (
                        await import("@/features/assistants/assistant-detail/AssistantPage")
                      ).AssistantPage,
                    }),
                  },
                ],
              },
            ],
          },
        ],
      },
      { path: "*", Component: NotFoundPage },
    ],
  },
];
