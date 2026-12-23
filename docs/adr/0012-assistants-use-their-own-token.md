# Un asistente entra con su propio token y no puede hacer todo lo que hace la persona

`/mcp` deja que un asistente consulte y, con permiso, registre. Cada uno tiene su token aleatorio y la base guarda solo su SHA-256: un hash lento protege contraseñas que se pueden adivinar, y 256 bits no se adivinan. Ni la sesión sirve en `/mcp` ni el token en `/api/v1`: así un token filtrado no puede darse permisos.

El servidor no guarda estado entre peticiones. El permiso y la desconexión se leen en cada una y surten efecto en la siguiente, sin Durable Objects.

## Qué no puede hacer

Crear o corregir ajustes, cerrar o reabrir un mes, tocar cuentas, categorías, plantillas o cortes, ni borrar lo que no registró. Son decisiones de la persona, y un nombre de movimiento puede traer texto que intente dar órdenes al asistente. Un ajuste, además, taparía el error que había que encontrar.

## Consecuencias

- Las herramientas llaman a los mismos servicios que las rutas. Reciben una `AssistantIdentity`, que no dice cómo se autenticó: OAuth se suma en `require-assistant.middleware.ts` sin tocarlas.
- Cada escritura guarda su cambio en `assistant_changes`, en el mismo `batch` y primero: él lleva las condiciones y la clave de idempotencia, y lo demás solo pide que él esté. Una condición nueva de `insertable` o `UPDATABLE` vale para los dos sin repetirla.
- La clave de idempotencia es del asistente, no el `id` del movimiento (ADR 0002): cubre también las correcciones, y una fecha omitida sigue siendo la misma petición pasada la medianoche.
- Deshacer compara el movimiento con la foto que dejó el cambio. Las fotos se comparan como texto, así que un campo nuevo de `movements` que se deba respetar va en `snapshotFields`, y las fotos ya guardadas necesitan una migración que lo agregue.
- Un asistente desconectado se conserva, porque sus movimientos lo nombran.
- El índice único de `token_hash` no empieza por `user_id`, como los demás (ADR 0002): el token se busca antes de saber de quién es.
- Deshacer una corrección regresa también `updated_at`, porque la importación reconoce por él lo que la persona editó. Quien busque qué cambió desde cierta hora mira además `undone_at` (`undoneAfter`), como las pistas del cierre.
- La persona deshace desde la app con el mismo servicio que el asistente (`undoChange`), así que valen las mismas condiciones. También sirve con uno ya desconectado.
