# Implementar en un worktree

Para el agente que implementa un ticket o un encargo en su propio worktree. Quien lo lanza integra: hace el push, el PR y la limpieza.

## Antes de empezar

1. Lee el ticket entero con `pnpm issue <número>`. De su spec padre (`## Parent`), solo lo que decide cómo construir: `pnpm issue <spec> --sin-comentarios --seccion "Implementation Decisions" --seccion "Out of Scope"`.
2. Lee `CODING_STANDARDS.md` y los ADR de `docs/adr/` cuyo título toque tu área.
3. Cruza los términos del ticket con `GLOSSARY.md`. Uno que falta o que significa otra cosa es una decisión pendiente: repórtala antes de programarla.
4. Prepara el worktree, que nace sin dependencias: `pnpm install`. Para abrir la app hacen falta también `apps/api/.dev.vars` (un secreto nuevo, como en el README) y `pnpm db:migrate:local`; cada worktree tiene su propia base local.

## Mientras trabajas

- Corre las pruebas de lo que tocas (`pnpm --filter api test <archivo>` o `pnpm --filter web test <archivo>`) y `pnpm typecheck`. Todas (`pnpm test`), una vez al final; si tocaste una pantalla, también `pnpm test:e2e`.
- Las pruebas van en primer plano, con el timeout máximo de la llamada. `pnpm test` y `pnpm test:e2e` corren de a una entre todos los worktrees: si otra va primero, esperan su turno y dicen a cuál.
- Si cambias `schema.ts`: `pnpm db:generate`, `pnpm db:migrate:local`, y guarda la migración en el mismo commit.
- Una prueba existente que falla por lo nuevo: si el ticket decide esa conducta, ajústala y nómbrala en el reporte. Si no la decide, déjala como está y repórtala con el caso que se rompe.
- Una pantalla nueva o cambiada se abre y se captura a ancho de teléfono, en claro y en oscuro. `pnpm user:create local` pide los datos en una terminal interactiva; después, `pnpm demo:seed local` la llena.
- La app, la API y las e2e abren en los puertos de tu worktree: `pnpm ports` los dice. Si uno está ocupado, lo dejó abierto algo de tu worktree: termina los procesos que lanzaste tú, por su pid.
- Usa tu propio navegador: `playwright-cli -s=<carpeta del worktree>` en cada llamada. El nombre de la rama no sirve: su `/` lo hace fallar.
- Trabaja solo contra `local`. `staging` y `production` son ambientes reales y los maneja la sesión principal.

## Antes de reportar

1. Trae la base a tu rama (`git fetch` y `git merge origin/main`, o la rama de integración que te indicaron) y repite tus pruebas: otro trabajo pudo entrar mientras tanto.
2. `pnpm check:fix`, `pnpm typecheck`, `pnpm db:check`, `pnpm test` y, si tocaste una pantalla, `pnpm test:e2e` terminan bien.
3. Todo queda en commits de tu rama, con el árbol limpio y sin push.
4. Reporta en pocas líneas: rama y ruta del worktree, qué cambió, resultado de las pruebas, rutas absolutas de las capturas, decisiones que tomaste y lo que quedó sin hacer o sin comprobar.
