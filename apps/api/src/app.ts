import { MAX_BODY_BYTES } from "contract";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { secureHeaders } from "hono/secure-headers";
import { assetsRoutes } from "./core/assets/assets.routes.ts";
import type { AppEnv } from "./core/config/env.ts";
import { errorBody, handleError, handleNotFound } from "./core/errors/api-error.ts";
import { noStore } from "./core/middleware/no-store.middleware.ts";
import { sameOrigin } from "./core/middleware/same-origin.middleware.ts";
import { accountsRoutes } from "./features/accounts/accounts.routes.ts";
import { assistantsRoutes } from "./features/assistants/assistants.routes.ts";
import { authRoutes, signInRoutes } from "./features/auth/auth.routes.ts";
import { requireSession } from "./features/auth/middleware/require-session.middleware.ts";
import { cardsRoutes } from "./features/cards/cards.routes.ts";
import { categoriesRoutes } from "./features/categories/categories.routes.ts";
import { closingsRoutes } from "./features/closings/closings.routes.ts";
import { healthRoutes } from "./features/health/health.routes.ts";
import { mcpRoutes } from "./features/mcp/mcp.routes.ts";
import { movementsRoutes } from "./features/movements/movements.routes.ts";
import { notificationsRoutes } from "./features/notifications/notifications.routes.ts";
import { passkeySignInRoutes, passkeysRoutes } from "./features/passkeys/passkeys.routes.ts";
import { profileRoutes } from "./features/profile/profile.routes.ts";
import { templatesRoutes } from "./features/templates/templates.routes.ts";

const limitBody = bodyLimit({
  maxSize: MAX_BODY_BYTES,
  onError: (c) => c.json(errorBody(413), 413),
});

// El orden importa: lo que se registra después de `requireSession` ya exige sesión.
const api = new Hono<AppEnv>()
  .use(noStore)
  .use(sameOrigin)
  .use(limitBody)
  .route("/", signInRoutes)
  .route("/auth/passkey", passkeySignInRoutes)
  .use(requireSession)
  .route("/", authRoutes)
  .route("/accounts", accountsRoutes)
  .route("/assistants", assistantsRoutes)
  .route("/cards", cardsRoutes)
  .route("/categories", categoriesRoutes)
  .route("/closings", closingsRoutes)
  .route("/movements", movementsRoutes)
  .route("/notifications", notificationsRoutes)
  .route("/passkeys", passkeysRoutes)
  .route("/profile", profileRoutes)
  .route("/templates", templatesRoutes);

// Fuera de `/api/v1`: aquí entra un programa con su token, no el navegador con la sesión de la persona.
const mcp = new Hono<AppEnv>().use(noStore).use(limitBody).route("/", mcpRoutes);

const app = new Hono<AppEnv>()
  .use(secureHeaders())
  .route("/health", healthRoutes)
  .route("/api/v1", api)
  .route("/mcp", mcp)
  .route("/assets", assetsRoutes);

app.notFound(handleNotFound);
app.onError(handleError);

export { app };
/** Para el cliente RPC de `apps/web`. */
export type AppType = typeof app;
