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
- Las reglas viven en servicios sin `Context` de Hono; las rutas y las herramientas MCP solo los llaman. Una lectura sin reglas puede ir directo al repositorio.
- `user_id` en todas las tablas de la app y como primera columna de cada índice; las internas de Better Auth siguen su esquema. Las sumas las hace la base; ninguna consulta recorre la tabla completa (lo comprueba un test con `EXPLAIN QUERY PLAN`).
- Estructura: skills `hono-project-structure` y `react-vite-shadcn-project-structure`.

## Convenciones
- Identificadores, tablas y archivos en inglés; interfaz, comentarios y commits en español. Conventional Commits, sin atribución a IA.
- Los formularios usan React Hook Form: validan con las funciones de `contract`, sin adaptador de Zod, y los errores de la API pasan por `useFormAction`.
- Lo que se toca mide al menos 48×48 px; las acciones principales, 56 o más.
- Nunca se suben datos reales, correos ni secretos: ni en tests, ni en ejemplos, ni en documentación. Los datos de prueba son inventados.

## Comandos
- `pnpm dev`, `pnpm preview` (build servido por el Worker, con service worker), `pnpm check:fix`, `pnpm typecheck`, `pnpm test`, `pnpm db:check`. El resto, en el README.
- Una sola prueba: `pnpm --filter api test <archivo>` o `pnpm --filter web test <archivo>`.
- Al cambiar `apps/api/src/core/database/schema.ts`: `pnpm db:generate` y `pnpm db:migrate:local`.
- `pnpm demo:seed local` llena la app con datos inventados.
- `deploy:*`, `user:create staging|production`, `demo:seed staging` e `import:apply staging|production` tocan ambientes reales. `deploy:production` solo publica el commit de `origin/main` con el check `check` en verde.

## Decisiones que el código no explica solo
- Vite+ (`vp`) hace dev, build, test, lint y formato; no hay `vitest.config.ts` ni Prettier. `vite` y `vitest` van fijados a las versiones que trae Vite+: se suben juntos.
- La CSP no permite nada en línea: los scripts sueltos van en `apps/web/public` y los estilos en CSS.
- El inicio y cierre de sesión y el cambio de contraseña pasan por el `handler` de Better Auth, porque solo ahí aplica el límite por IP; la API traduce su respuesta a su propia forma de error. El límite por cuenta corre después, en `hooks.before`, y es más alto: una sola IP no puede dejar fuera a la dueña. Los dos viven en D1.
- Cada dominio define sus códigos y mensajes de error en su carpeta y los pasa a `errorBody`; `core/errors` solo tiene los generales.
- El service worker solo guarda la interfaz. Una ruta nueva del servidor fuera de `/api` se agrega a `apps/web/src/sw/server-routes.ts` y a `run_worker_first`; al proxy de Vite, solo si también existe en desarrollo (`/assets` no).
- Las tablas de la app usan llave `(user_id, id)` y llaves foráneas con `user_id`: la base misma impide apuntar a algo de otra persona, y el `id` que manda un cliente no revela si otro ya lo usa.
- D1 no tiene transacciones interactivas: las reglas que dependen de otras filas van dentro del `INSERT ... SELECT` o `UPDATE`; si no escribe, el servicio averigua por qué y lanza un `ApiError`. Lo atómico va en un solo `batch`.
- D1 admite 100 parámetros por sentencia y patrones `LIKE` de 50 bytes: la búsqueda usa `instr`, y varias filas a la vez van en un solo parámetro JSON con `json_each`.
- Una plantilla con fecha avanza en el mismo `batch` que su movimiento, antes de insertarlo y con la misma condición (`INSERTABLE`): después, un alta nueva y una repetida se verían igual. La siguiente fecha vive en `contract` (`nextDueDate`) y en SQL (`template-schedule.ts`); un test las compara.
- `movements.template_id` no tiene llave foránea a propósito: borrar una plantilla no toca sus movimientos.
- `movements.search` lo arma solo `movement-search.ts`; renombrar una cuenta o categoría lo actualiza en el mismo `batch`. Cada palabra lleva un espacio delante y la puntuación separa, para que `q` coincida solo al inicio de una palabra.
- La importación de Notion reemplaza todo lo que tiene `source = 'import'`. Sus ids salen del contenido original de cada fila (los nombres de Notion, sin URL): cambiar el mapa de categorías no los cambia, y por eso repetirla no duplica. Lo que no puede notar es un movimiento importado que se borró en la app: al repetirla, vuelve.
- Las cuentas, categorías y plantillas importadas llevan un UUID v8, que la app nunca genera. Así se distinguen sin una columna más.

## Agent skills

### Issue tracker

Los issues y specs viven en GitHub Issues, con `gh`; un issue se lee entero con `pnpm issue <número>`. Antes de crear, ordenar o cerrar issues y milestones, ver `docs/agents/issue-tracker.md`.

### Triage labels

Las cinco etiquetas por defecto: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. Ver `docs/agents/triage-labels.md`.

### Domain docs

Un solo contexto: `GLOSSARY.md` y `docs/adr/` en la raíz. Ver `docs/agents/domain.md`.
