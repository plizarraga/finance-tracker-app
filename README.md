# Finance Tracker

App personal de finanzas: una PWA y su API en un solo Worker de Cloudflare, con D1. Las reglas del producto y de la arquitectura están en [CLAUDE.md](CLAUDE.md).

## Arrancar en local

Pide Node 24 (`.node-version`) y pnpm 11.

```bash
pnpm install
echo "BETTER_AUTH_SECRET=$(openssl rand -base64 32)" > apps/api/.dev.vars
pnpm db:migrate:local
pnpm user:create local   # pide correo, nombre y contraseña
pnpm dev                 # app en http://localhost:5173, API en http://localhost:8787
```

`pnpm dev` no registra el service worker. Para probar la PWA, `pnpm preview` construye la web y la sirve el Worker en `http://localhost:8787`.

## Comandos

| Comando | Qué hace |
| --- | --- |
| `pnpm check` / `pnpm check:fix` | Lint y formato; el segundo corrige |
| `pnpm typecheck` | Tipos de todos los paquetes |
| `pnpm test` | Pruebas; la API corre en el runtime de Workers con una D1 local |
| `pnpm build` | Construye la web en `apps/web/dist` |
| `pnpm db:generate` | Genera la migración al cambiar `schema.ts` |
| `pnpm db:check` | Falla si el esquema y las migraciones difieren |
| `pnpm demo:seed local` | Llena la única cuenta con datos inventados; `staging` también vale, `production` no. Repetirlo no duplica |
| `pnpm --filter api db:measure` | Mide las consultas con 50,000 movimientos inventados en una D1 local en memoria |

## Desplegar

Se hace a mano, con todo en un commit. `staging` y `production` tienen su propio Worker, su propia base y su propio secreto. La primera vez en cada ambiente:

```bash
pnpm --filter api exec wrangler login
openssl rand -base64 32 | pnpm --filter api exec wrangler secret put BETTER_AUTH_SECRET --env staging
pnpm deploy:staging
pnpm user:create staging
```

Después basta `pnpm deploy:staging` o `pnpm deploy:production`: construye la web, aplica las migraciones y publica. `GET /health` dice qué commit está corriendo.

Iniciar sesión gasta unos 160 ms de CPU por el cifrado de la contraseña, así que la cuenta de Cloudflare necesita Workers Paid: el plan gratuito corta a los 10 ms.
