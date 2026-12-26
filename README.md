# Finance Tracker

App personal de finanzas: una PWA y su API en un solo Worker de Cloudflare, con D1. Las reglas del producto y de la arquitectura están en [CLAUDE.md](CLAUDE.md); el vocabulario, en [GLOSSARY.md](GLOSSARY.md); las decisiones, en [docs/adr](docs/adr), y las reglas de código, en [CODING_STANDARDS.md](CODING_STANDARDS.md).

## Arrancar en local

Pide Node 26 (`.node-version`) y pnpm 11.

```bash
pnpm install
echo "BETTER_AUTH_SECRET=$(openssl rand -base64 32)" > apps/api/.dev.vars
pnpm db:migrate:local
pnpm user:create local   # pide correo, nombre y contraseña
pnpm dev                 # app en http://localhost:5173, API en http://localhost:8787
```

`pnpm dev` no registra el service worker. Para probar la PWA, `pnpm preview` construye la web y la sirve el Worker en `http://localhost:8787`.

Esos puertos son los del checkout principal. Cada worktree tiene los suyos, fijos, para que varias sesiones trabajen a la vez: `pnpm ports` los dice.

## Comandos

| Comando | Qué hace |
| --- | --- |
| `pnpm check` / `pnpm check:fix` | Lint y formato; el segundo corrige |
| `pnpm typecheck` | Tipos de todos los paquetes |
| `pnpm test` | Pruebas; la API corre en el runtime de Workers con una D1 local. Esta y `pnpm test:e2e` corren de a una entre todos los worktrees: la segunda espera su turno |
| `pnpm test:e2e` | Construye la web y la recorre con Playwright sobre una D1 local recién hecha, que se borra al terminar. La primera vez: `pnpm --filter e2e exec playwright install --only-shell chromium` |
| `pnpm build` | Construye la web en `apps/web/dist` |
| `pnpm design:captures` | Toma cada pantalla y recorrido, en claro y oscuro, con datos inventados; quedan en `e2e/.captures/`. Para qué sirven: `docs/agents/design.md` |
| `pnpm design:bundle` | Arma los componentes reales de la app para el Design System, en `scripts/design-system/.out/` |
| `pnpm db:generate` | Genera la migración al cambiar `schema.ts` |
| `pnpm db:check` | Falla si el esquema y las migraciones difieren |
| `pnpm vapid:keys https://<dominio>` | Genera llaves para los avisos y las imprime, también la privada |
| `pnpm passkeys:reset local` | Borra las passkeys de una persona, para que vuelva a entrar con su contraseña; también `staging` y `production`. Pide el correo y confirmar. Cuándo usarlo: [Recuperar el acceso](#recuperar-el-acceso) |
| `pnpm demo:seed local` | Llena la única cuenta con datos inventados; `staging` también vale, `production` no. Repetirlo no duplica |
| `pnpm import:check <carpeta>` | Simula la importación de Notion en una base en memoria y escribe `<carpeta>/reporte.md` |
| `pnpm import:apply <carpeta> local` | Importa de verdad, después de simular y confirmar; también `staging` y `production` |
| `pnpm --filter api db:measure` | Mide las consultas con 50,000 movimientos inventados en una D1 local en memoria |

## Antes de cada push

`pnpm install` instala un hook que rechaza el push directo a `main`, pide que no haya cambios sin guardar y corre `pnpm check`, `pnpm typecheck` y `pnpm db:check`. Las pruebas corren en la CI. En una emergencia, `git push --no-verify` lo salta.

## Recuperar el acceso

En cuanto hay una passkey, la contraseña sola ya no abre la app ([ADR 0015](docs/adr/0015-a-passkey-replaces-the-password.md)). Si se pierden todas:

1. `pnpm passkeys:reset production` pide el correo, dice cuántas va a borrar y pide escribir el nombre del ambiente. Las sesiones abiertas siguen abiertas.
2. Entra con tu correo y tu contraseña.
3. En Tú → Passkeys, crea otra.

Si además olvidaste la contraseña, el comando no basta: hoy no hay forma de cambiarla sin saber la actual, y `pnpm user:create` no hace nada si ya hay un usuario.

## Conectar un asistente

Un asistente (Claude, ChatGPT o Muse) consulta las cuentas y, si se lo permites, registra. Se conecta en la app, en Tú → Asistentes. Cómo conectarlo, qué pedirle y qué hacer si falla: [docs/assistants.md](docs/assistants.md).

## Importar de Notion

La carpeta lleva las exportaciones y lo que se decide sobre ellas:

```
config.json       cuentas, categorías, ajustes, movimientos extra y totales esperados
plantillas.json   opcional
2025/             expenses2025.csv, incomes2025.csv, transfers2025.csv; una carpeta por año
```

El formato de los dos JSON está en `apps/api/scripts/import/config.ts`; un ejemplo inventado, en `test-source.ts`.

1. `pnpm import:check <carpeta>` hasta que diga «Cuadra». Un total distinto del esperado impide importar; un saldo distinto, o una plantilla cuya próxima fecha se salta una sin registrar, solo avisa.
2. Leer `reporte.md`, sobre todo el mapa de categorías y lo que hay por revisar.
3. `pnpm import:apply <carpeta> staging` y luego `production`. Cada una pide escribir el nombre del ambiente e imprime antes el comando para regresar la base a como estaba.

Se puede repetir con una exportación nueva: lo importado queda como ella dice y lo registrado en la app no se toca. Si algo importado ya se editó en la app, o si hay un mes cerrado, se detiene sin escribir.

Una cuenta de crédito puede llevar `statementDay` (día de corte, 1 a 28) y `limits` (`[{ "fromDate": "2026-01-01", "cents": 9000000 }]`). Solo llenan lo que falte: al repetir gana lo capturado en la app, y la importación avisa si el archivo dice otra cosa.

## Desplegar

Se hace a mano, con todo en un commit. `staging` y `production` tienen su propio Worker, su propia base, su propio secreto y su propio dominio:

| Ambiente | Dirección |
| --- | --- |
| `staging` | `https://finanzas-staging.grintalabs.com` |
| `production` | `https://finanzas.grintalabs.com` |

El dominio está en `routes` de `apps/api/wrangler.jsonc`; al desplegar, Wrangler crea su DNS y su certificado. Cambiarlo obliga a iniciar sesión, instalar la app y activar los avisos otra vez, a borrar las passkeys con `pnpm passkeys:reset` y crearlas de nuevo, a reconectar los asistentes y a cambiar el secreto `VAPID_SUBJECT` por la dirección nueva; las llaves se quedan. La primera vez en cada ambiente:

```bash
pnpm --filter api exec wrangler login
openssl rand -base64 32 | pnpm --filter api exec wrangler secret put BETTER_AUTH_SECRET --env staging
pnpm deploy:staging
pnpm user:create staging
```

Los avisos necesitan además sus llaves, distintas en cada ambiente. Sin ellas la app funciona y dice que no están disponibles. Este comando las genera y las guarda como secretos sin mostrarlas:

```bash
node apps/api/scripts/vapid-keys.ts https://<dominio> | pnpm --filter api exec wrangler secret bulk --env staging
```

Generarlas otra vez obliga a activar los avisos de nuevo en cada dispositivo. En local van en `apps/api/.dev.vars`. Qué se avisa y cómo se apaga: [ADR 0013](docs/adr/0013-notifications-belong-to-a-session.md).

Después basta `pnpm deploy:staging`, o `pnpm release` para [publicar una versión](#publicar-una-versión) en producción, que termina en `pnpm deploy:production`. Los dos despliegues hacen lo mismo: construye la web, imprime el marcador de D1, aplica las migraciones, publica y espera a que `GET /health` responda con ese commit. Producción solo acepta el commit de `origin/main` con el check `check` de la CI en verde (para leerlo usa `gh` con la sesión iniciada) y con su tag de versión en `origin`.

Qué versión corre lo dicen el pie de la pestaña Tú, para lo instalado en ese dispositivo, y `GET /health`, para el servidor. El pie dice el ambiente, el último tag y el commit; en `/health`, `v1.0.0+3` son 3 commits después de `v1.0.0`. Un build que no es de un despliegue dice «Local».

- **Si `/health` no coincide:** el Worker ya se publicó y volver a desplegar no lo arregla. Revisa [cloudflarestatus.com](https://www.cloudflarestatus.com) y abre `/health` de nuevo en unos minutos.
- **Si una migración salió mal:** corre el comando `wrangler d1 time-travel restore` que se imprimió antes de migrar. Se pierde todo lo registrado después de ese punto, y el código publicado no cambia.

Iniciar sesión gasta unos 160 ms de CPU por el cifrado de la contraseña, así que la cuenta de Cloudflare necesita Workers Paid: el plan gratuito corta a los 10 ms.

### Publicar una versión

1. Con el cambio en `main`, mira la última: `git ls-remote --tags origin`.
2. Elige el número, `vMAYOR.MENOR.PARCHE`. La primera es `v1.0.0`.
   - **PARCHE**: solo arreglos (`v1.0.0` → `v1.0.1`).
   - **MENOR**: algo nuevo o distinto en la app (`v1.0.1` → `v1.1.0`).
   - **MAYOR**: obliga a hacer algo al actualizar, como volver a conectar los asistentes (`v1.1.0` → `v2.0.0`).
3. Publícala. Espera la CI de ese commit, sube el tag solo si queda en verde y despliega; si el despliegue falla, el mismo comando lo retoma:

```bash
git switch main && git pull
pnpm release v1.1.0
```

Si el commit tiene varios tags de versión, vale el mayor. Los tags con otra forma no cuentan. Uno ya publicado no se mueve: otro cambio lleva otro número.
