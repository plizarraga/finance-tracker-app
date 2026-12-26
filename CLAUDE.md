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

## Qué leer antes de tocar

| Si vas a | Lee |
| --- | --- |
| Escribir o revisar código: capas, consultas, formularios, pruebas | `CODING_STANDARDS.md` |
| Nombrar algo del dominio, en código, interfaz o issues | `GLOSSARY.md` |
| Escribir o cambiar un texto que ve la persona: pantallas, avisos, errores, asistentes | `docs/copy.md` |
| Cambiar saldos o el esquema de movimientos | `docs/adr/0001` |
| Crear una tabla, una llave o un alta | `docs/adr/0002` |
| Escribir en D1 con una regla que mira otras filas | `docs/adr/0003` |
| Tocar plantillas o su siguiente fecha | `docs/adr/0004` |
| Tocar la búsqueda, o renombrar cuentas o categorías | `docs/adr/0005` |
| Tocar la sesión, la contraseña o los límites de intentos | `docs/adr/0006` |
| Tocar cómo se entra a la app, o las passkeys | `docs/adr/0015` |
| Tocar el service worker o agregar una ruta fuera de `/api` | `docs/adr/0007` |
| Tocar la importación de Notion o generar ids | `docs/adr/0008` |
| Tocar los cortes de la tarjeta o usar el día de hoy en la API | `docs/adr/0009` |
| Escribir algo que mueva saldos, o tocar el cierre de mes | `docs/adr/0010` |
| Guardar algo en el teléfono, o tocar el alta desde Registrar | `docs/adr/0011` |
| Tocar `/mcp`, los asistentes o lo que pueden hacer | `docs/adr/0012` |
| Tocar los avisos, sus textos o la tarea de cada hora | `docs/adr/0013` |
| Escribir en movimientos, cuentas, categorías, plantillas, tarjetas, cierres, asistentes o passkeys, o tocar la bitácora | `docs/adr/0014` |
| Crear una pantalla o un componente compartido, o agregar, quitar o reacomodar elementos en una | `docs/agents/design.md` |
| Implementar en un worktree, o lanzar un agente que lo haga | `docs/agents/worktree-implementer.md` |

Una decisión nueva, difícil de revertir y que sorprendería a quien lea el código, va en un ADR; una regla que se revisa en cada diff, en `CODING_STANDARDS.md`. Aquí solo queda lo que hace falta en toda sesión.

## Siempre
- Una pantalla nueva, o un cambio que agrega, quita o reacomoda elementos, se aprueba en el lienzo antes de programarse. Textos, colores ya definidos y errores van directo al código.
- Un PR que cambia pantallas o componentes compartidos termina con el lienzo y el Design System al día (`docs/agents/design.md`), no al integrarse.
- Nunca se suben datos reales, correos ni secretos: ni en tests, ni en ejemplos, ni en documentación. Los datos de prueba son inventados.
- Identificadores, tablas y archivos en inglés; interfaz, comentarios y commits en español. Conventional Commits, sin atribución a IA.

## Comandos
- `pnpm dev`, `pnpm preview` (build servido por el Worker, con service worker), `pnpm check:fix`, `pnpm typecheck`, `pnpm test`, `pnpm test:e2e`, `pnpm db:check`. El resto, en el README.
- Una sola prueba: `pnpm --filter api test <archivo>` o `pnpm --filter web test <archivo>`.
- Al cambiar `apps/api/src/core/database/schema.ts`: `pnpm db:generate` y `pnpm db:migrate:local`.
- `pnpm ci:wait <PR | commit>` espera la CI y dice cómo quedó: úsalo después de un push o antes de integrar, en vez de una espera propia con `gh`. Si eres un agente, córrelo en segundo plano.
- `pnpm demo:seed local` llena la app con datos inventados.
- `release`, `deploy:*`, `user:create staging|production`, `passkeys:reset staging|production`, `demo:seed staging` e `import:apply staging|production` tocan ambientes reales. Producción se publica con `pnpm release vMAYOR.MENOR.PARCHE`, que espera la CI de `origin/main` antes de subir el tag (README, «Publicar una versión»).

## Agent skills

### Issue tracker

Los issues y specs viven en GitHub Issues, con `gh`; un issue se lee entero con `pnpm issue <número>`. Antes de crear, ordenar o cerrar issues y milestones, ver `docs/agents/issue-tracker.md`.

### Triage labels

Las cinco etiquetas por defecto: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. Ver `docs/agents/triage-labels.md`.

### Domain docs

Un solo contexto: `GLOSSARY.md` y `docs/adr/` en la raíz. Ver `docs/agents/domain.md`.
