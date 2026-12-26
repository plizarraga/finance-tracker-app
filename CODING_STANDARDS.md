# Estándares de código

Lo que `code-review` comprueba en un diff y las pruebas, los tipos o el lint no detectan por sí solos. Las reglas del producto y el idioma del código están en `CLAUDE.md`. La estructura de carpetas sigue los skills `hono-project-structure` y `react-vite-shadcn-project-structure`; el porqué de las decisiones está en `docs/adr/`.

## Todo el repo

- Los conceptos se nombran como en `GLOSSARY.md`.
- El dinero y las fechas se leen y se muestran con las funciones de `contract` (`parseCents`, `formatCents`, `localDate`), no con aritmética propia.
- Una regla que usan la API y la web vive en `packages/contract`, una sola vez y sin dependencias de las apps. La web toma de la API solo tipos.
- En `contract`, lo que usa Zod va en `*.schema.ts` y las reglas puras aparte. La web importa de los esquemas solo tipos: un valor le suma 26 kB.
- Un comentario explica por qué, no qué. Un caso raro que el código resuelve queda dicho junto a él.
- Los correos de prueba son de `example.com`.
- La interfaz y `docs/assistants.md` nombran solo asistentes ya probados con el servidor MCP. Uno nuevo entra cuando el PR dice quién lo conectó y qué consultó.

## API

- La ruta valida con el esquema de `contract` (`validate`), llama a un servicio y responde. El servicio recibe `db` y `userId`, nunca el `Context` de Hono, para que las herramientas MCP puedan llamarlo. Una lectura sin reglas va de la ruta al repositorio.
- Una ruta que exige sesión se registra en `app.ts` después de `requireSession`.
- Con una passkey, la contraseña sola no abre sesión (ADR 0015). Otra forma de entrar respeta esa regla, y su prueba comprueba que el rechazo no deja sesión ni cookie.
- Toda consulta filtra por `user_id`, y todo índice empieza por él.
- Una regla que depende de otras filas va dentro de la sentencia que escribe, y lo atómico en un solo `batch` (ADR 0003).
- Toda alta acepta un `id` del cliente: repetirla devuelve lo mismo y no crea otro. La única excepción es crear una passkey (ADR 0002).
- Toda escritura en movimientos, cuentas, categorías, plantillas, tarjetas, cierres, asistentes o passkeys pasa por `auditedBatch` o `personWriter`, que lo usa, nunca por `db.batch` ni `.run()`, y su prueba comprueba la fila de la bitácora y que un rechazo, un reintento y un guardado igual no la dejan (ADR 0014). Lo derivado que no deja fila lo dice un comentario o ese ADR.
- Cómo se guarda un objeto en la bitácora se define una vez, en `<dominio>-audit.ts`: una columna nueva se agrega ahí, y nunca un token, su hash, una contraseña o un correo.
- Las sumas las hace la base. Una consulta nueva sobre una tabla que crece se agrega a la prueba de planes de su dominio (`<dominio>.plans.test.ts`).
- D1 admite 100 parámetros por sentencia: varias filas van en un solo parámetro JSON con `json_each`. Sus patrones `LIKE` llegan a 50 bytes: se busca con `instr`.
- Cada dominio define sus errores en `<dominio>-errors.ts`, con código en inglés y un mensaje en español que le dice a la persona qué hacer. `core/errors` solo tiene los generales.
- En las herramientas de `/mcp`, `summary` se le lee tal cual a la persona: sigue `docs/copy.md`, y los demás campos son datos con su formato fijo. Lo que cambie en su sección «Respuestas de un asistente» se cambia en `instructions.ts` en el mismo PR. Una herramienta cuya frase es para la persona lo declara con `tellFirst`, que también dice qué va después.
- Los logs llevan nombre y mensaje del error, nunca el objeto completo: puede traer datos. `describeError` también quita los parámetros de una consulta de Drizzle, que vienen en el mensaje.
- De cada llamada a una herramienta de `/mcp`, `logToolCalls` deja una sola línea: quién (`assistantId`), cuál (`tool`, o `unknown` si no existe), cómo terminó (`outcome`: `ok` o el código del error), cuánto tardó y cuántos caracteres recibió el asistente. Nunca los argumentos, la respuesta, el mensaje del error ni el nombre que mandó el cliente. Un campo nuevo se agrega ahí, y su prueba en `mcp.calls.test.ts` busca que no salgan los datos de un alta.

### Base de datos

- Lo que siempre debe cumplirse en una fila va como `CHECK`, sin nombrar la tabla en la condición: con ella dejaría de valer cuando Drizzle rehaga la tabla.
- Agregar un `CHECK` a una tabla que existe la rehace: si puede ir en una columna nueva, escribe a mano el `ADD COLUMN … CHECK` y conserva el snapshot generado (como en `0006`). Si no, revisa el `INSERT ... SELECT` generado. En los dos casos, prueba la migración con filas guardadas antes (`migrations.test.ts`).
- Toda tabla lleva `created_at`, y `updated_at` solo si sus filas se editan. Quién hizo el cambio va en la bitácora, no en una columna. Un dato nuevo de la persona que se pueda editar se suma a ella.
- Una migración ya publicada no se edita; se agrega otra.

## Web

- Los datos se piden con las consultas de `features/<feature>/api/`, y toda petición pasa por `send`, que convierte la respuesta en `ApiError`.
- Los formularios usan React Hook Form con `noValidate`: validan con las funciones de `contract`, sin adaptador de Zod, y mandan con `useFormAction`. El error de la API aparece junto a su campo (`fieldOf`), sin borrar lo escrito.
- El `id` de un alta se crea una vez por formulario abierto, para que reintentar no duplique. Lo que se registra desde Registrar pasa por `outboxWriter`, que lo guarda en el teléfono y lo manda después; las demás altas de movimientos, por `createOnce`, que recuerda las que quedaron sin respuesta (ADR 0011).
- Cada consulta tiene sus tres estados: cargando, fallo con reintento y vacío. Si falló una actualización, se queda lo que ya se veía (`combineQueries`).
- Lo que se toca mide al menos 48×48 px; las acciones principales, 56 o más. Una pantalla nueva se agrega a `e2e/screens/tap-targets.spec.ts`, que falla si algo mide menos, se encima o queda tapado.
- Las medidas salen de la escala, y letra y radios, de los nombres de `globals.css`:
  - Letra: `xs` 12, `sm` 14, `md` 15, `base` 17, `lg` 20 (título de sección y de hoja), `xl` 28 (`ScreenTitle`), `2xl` 40 y `3xl` 64. Solo una cifra que tiene que caber en un renglón lleva `min(…, …vw)`.
  - Fila: `min-h-16` con un renglón, `min-h-18` con dos.
  - Radio: `lg` 8, `2xl` 16, `card` 22, `sheet` 28 y `full`.
  - Espacio entre elementos: 4, 8, 12, 16, 24, 32 y 56 px.
  - Íconos con trazo de 1.8; solo la palomita de `TickBox` lleva 3.
- Lo que borra, archiva o cierra la sesión va en rojo y pregunta antes con `ConfirmSheet`: qué se borra, qué cambia de verdad y el foco en «Cancelar». Restaurar, deshacer y saltar una fecha no preguntan, salvo cuando deshacer borra: deshacer el alta de un asistente quita el movimiento, así que pregunta.
- Todo control tiene nombre accesible, y todo error se anuncia y se liga a su campo (`FieldRow`).
- La CSP no permite nada en línea: los scripts sueltos van en `apps/web/public` y los estilos, en clases o en CSS.
- `components/ui/` es solo shadcn. Algo pasa a `shared/` cuando lo usa un segundo feature.

## Pruebas

El estándar de las pruebas unitarias, de componente y de API es el skill `unit-testing-expert`; aquí va lo propio del repo y lo que se aparta de él. `e2e/` queda fuera del skill.

- Prueban lo que se ve desde fuera: la API, por HTTP con `signedInClient` contra una D1 real; la web, la app completa con `openApp` y `stubApi`. Una función pura se prueba directo.
- Lo que solo se comprueba en un navegador (medidas, foco, recorridos completos) va en `e2e/`, contra el Worker y una D1 recién hecha.
- Los elementos se buscan por rol y nombre, como los encuentra una persona.
- En la web, el cuerpo enviado se revisa con el esquema de `contract`, para que el doble no acepte lo que la API rechazaría.
- Una escritura prueba el camino feliz, cada rechazo con su código, la repetición con el mismo `id` y que otra persona no la alcance.
- Antes de afirmar que algo no está, la prueba espera a que su contenedor se haya pintado.
- En `e2e/`:
  - La respuesta simulada se instala antes de abrir la página, y se espera un texto que solo sale con ella: si no, se puede medir la verdadera. Puede ir después si la petición nace de un clic posterior o si luego hay una carga completa.
  - Se mide solo después de `settle` (`support/settle.ts`), que espera la letra y las animaciones; `findTargetProblems` ya la llama.
  - Lo que una prueba cambia en la base se restaura en `afterEach`, no en su última línea: la comparten todas.
  - Una prueba que guarda algo que la API no puede borrar, como un corte o un cierre, usa su propio usuario (`withOwnUser`).
- Una prueba de orden registra en momentos distintos y compara los nombres en el orden que espera la persona. El `id` va en contra de ese orden, para que no sea lo que decide.
- Los casos de una misma conducta van en `test.each`.
- Un arreglo trae la prueba que fallaba. Un diff que cambia la entrada o lo esperado de una prueba existente explica por qué.

### Apoyos

- Una fábrica (`build…`, en `*.factory.ts`) solo arma datos: valores por defecto válidos más un `Partial` de cambios, sin `object` ni `any`; lo que no puede inventar se pide en el tipo.
  - En `packages/contract/src/test/`, y se importan de `contract/test`: lo que se manda a la API (`buildNew…`, `buildStatementCapture`, con los tipos de entrada de los esquemas) y lo que devuelve (`buildTemplate`).
  - En `apps/api`, junto a lo que las usa, las de datos que no pasan por la API: `buildImportedMovement` y las de `scripts/import/import-config.factory.ts`.
  - En `apps/web`, una por entidad y junto a su función (`accounts/test/account.factory.ts`), lo que responde la API de mentira. Sus valores van fijos, porque casi todos se leen en la pantalla.
- Una ayuda llama a la API y vive en el `test/` de su función, como `cards/test/cards.ts`; lo compartido entre funciones va en `apps/api/src/test/`.
- `createLedger` crea las cuentas y categorías de siempre y junta con sus ids los datos y las llamadas de movimientos. Vive en `movements/test/` porque todo eso existe para registrar movimientos. La prueba que compara saldos le pasa sus aperturas. `templatesOf` suma las plantillas a ese libro; `createMarchClosing`, el cierre de marzo, y `createMarchCard`, la tarjeta con su corte del 15 de marzo.
- En `apps/web/src/test/`, `stubApi` es la API de mentira y `signedInApi` sus respuestas comunes (sesión, sin foto de perfil, cuentas y categorías): `stubApi({ ...signedInApi({ accounts: () => […] }), … })`. Lo que se le manda se lee con el esquema de `contract`. Toda prueba que abre la app (`openApp`) declara el doble del service worker: `vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));`. `saveEmptyData` deja datos guardados en el teléfono, para que la app se pinte sin esperar la sesión. `held` es una respuesta que no llega hasta que la prueba la suelta. Lo que hace la persona (`tap`, `follow`, `typeAmount`) y lo que lee está en `actions.ts`; los campos de un formulario, en `fields.ts` (`fill`, `valueOf`, `errorOf`). `sessionApi`, en `auth/test/`, es la sesión que se inicia, se cierra o vence.
- En `scripts/import`, `test-source.ts` arma una exportación completa, `plan-of.ts` la convierte en plan (`planOf`) o en plan y errores (`resultOf`), e `imported-db.ts` la importa y lee la base entera (`dump`).
- Ni las fábricas ni las ayudas tienen `expect`: devuelven lo que la prueba compara, o lanzan un error si no pudieron preparar.
- Un cuerpo inválido a propósito se escribe en la prueba con `as unknown as Tipo`; al probar un esquema directo, la entrada es `unknown`.
- El `setup` solo suple el entorno (la base migrada y vacía, la semilla). Un doble que cambia conducta, como el reloj, se declara en el archivo que lo usa.

### Excepciones al skill

- **Títulos** en español con la conducta que se espera, sin «When…, then…»: es el idioma del repo y la conducta ya dice el caso.
- **Datos al azar** solo donde el valor no importa, con faker y semilla; si una prueba falla, imprime la `VITE_FAKER_SEED` que la repite. Los montos, fechas y nombres que explican un resultado van fijos: si no, lo esperado tendría que recalcularse como lo hace el código.
- **Bucles** solo si repetir es lo que se prueba, como muchos pasos seguidos sobre los mismos datos: en `test.each` cada caso empieza con la base vacía.
- **Tiempo fijo** solo en el `afterEach` de `apps/web/src/test/setup.ts`, que espera 10 ms a que terminen las peticiones de la prueba que acabó: si no, guardarían su respuesta en el teléfono de la que sigue. No hay señal que esperar: el `QueryClient` vive dentro de `App`, algunas pruebas dejan a propósito una petición sin respuesta, y lo que sigue a una respuesta (leerla, guardarla) no se ve desde fuera.
- **Estructura** (`querySelector`, `parentElement`) solo para lo que no tiene rol, y dentro de una ayuda: los `meta` del color del tema y, en `sheet.test.tsx`, el panel que se mueve y el contenido que se desplaza.
- **Base directa** solo para lo que la API no ofrece: importación, migraciones, restricciones, planes de consulta, dar de alta usuarios y vencer sesiones o límites. Lo demás se prepara y se lee por HTTP.
