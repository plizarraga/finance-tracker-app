# Finance Tracker

App personal de finanzas, en uso desde el 1-ene-2027. Registrar en el teléfono con plantillas; cuadrar cada mes en la computadora.

## Reglas del producto
- Una pantalla, una tarea. Interfaz en español, minimalista.
- Dinero en **centavos enteros**; nunca `float`. Fecha como día local `YYYY-MM-DD`, sin hora.
- El saldo se calcula, nunca se guarda: apertura + entradas − salidas con fecha ≥ apertura de la cuenta.
- Una sola tabla de movimientos: `expense`, `income`, `transfer`, `adjustment`. Los ajustes mueven saldo, no reportes.
- Tarjeta de crédito: el saldo es lo que se debe. La compra es gasto el día que se hace; el corte en que entró se guarda aparte. El pago es transferencia.
- Nada se registra solo: recurrentes y rendimientos se proponen y la persona confirma.
- Toda alta acepta clave de idempotencia.

## Arquitectura
- Monorepo pnpm: `apps/api` (Hono en un Worker, D1 + Drizzle, Better Auth), `apps/web` (React + shadcn, PWA), `packages/contract` (Zod y reglas puras). Un solo Worker sirve la API y la app.
- La lógica vive en servicios sin `Context` de Hono; las rutas y las herramientas MCP solo los llaman.
- `user_id` en todas las tablas y como primera columna de cada índice. Las sumas las hace la base; ninguna consulta recorre la tabla completa (lo comprueba un test con `EXPLAIN QUERY PLAN`).
- Estructura: skills `hono-project-structure` y `react-vite-shadcn-project-structure`.

## Convenciones
- Identificadores, tablas y archivos en inglés; interfaz, comentarios y commits en español. Conventional Commits, sin atribución a IA.
- Lo que se toca mide al menos 48×48 px; las acciones principales, 56 o más.
- Nunca se suben datos reales, correos ni secretos: ni en tests, ni en ejemplos, ni en documentación. Los datos de prueba son inventados.

## Comandos
- `pnpm dev`, `pnpm preview` (build servido por el Worker, con service worker), `pnpm check:fix`, `pnpm typecheck`, `pnpm test`, `pnpm db:check`. El resto, en el README.
- Una sola prueba: `pnpm --filter api test <archivo>` o `pnpm --filter web test <archivo>`.
- Al cambiar `apps/api/src/core/database/schema.ts`: `pnpm db:generate` y `pnpm db:migrate:local`.
- `deploy:*` y `user:create staging|production` tocan ambientes reales.

## Decisiones que el código no explica solo
- Vite+ (`vp`) hace dev, build, test, lint y formato; no hay `vitest.config.ts` ni Prettier. `vite` y `vitest` van fijados a las versiones que trae Vite+: se suben juntos.
- La CSP no permite nada en línea: los scripts sueltos van en `apps/web/public` y los estilos en CSS.
- Better Auth no se monta como handler: la API llama a sus métodos y responde con su propia forma de error. Los límites de intentos por IP y por cuenta viven en D1.
- El service worker solo guarda la interfaz. Una ruta nueva del servidor fuera de `/api` se agrega a `apps/web/src/sw/server-routes.ts`, a `run_worker_first` y al proxy de Vite.
