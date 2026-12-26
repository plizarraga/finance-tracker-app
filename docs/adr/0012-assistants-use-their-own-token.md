# Un asistente entra con su propio token y no puede hacer todo lo que hace la persona

`/mcp` deja que un asistente consulte y, con permiso, registre. Cada uno tiene su token aleatorio y la base guarda solo su SHA-256: un hash lento protege contraseñas que se pueden adivinar, y 256 bits no se adivinan. Ni la sesión sirve en `/mcp` ni el token en `/api/v1`: así un token filtrado no puede darse permisos.

El servidor no guarda estado entre peticiones. El permiso, la desconexión y la caducidad se leen en cada una y surten efecto en la siguiente, sin Durable Objects.

## Qué no puede hacer

Crear o corregir ajustes, cerrar o reabrir un mes, tocar cuentas, categorías, plantillas o cortes, ni borrar lo que no registró. Son decisiones de la persona, y un nombre de movimiento puede traer texto que intente dar órdenes al asistente. Un ajuste, además, taparía el error que había que encontrar.

## Cambiar el token, que caduque y eliminar

- El token se cambia en la misma fila: el asistente conserva nombre, permiso, zona e historial, y el anterior deja de servir en la siguiente petición. No conviven los dos ni un rato, porque se cambia justo cuando el de antes pudo filtrarse.
- Cada petición de cambio dice qué `token_version` reemplaza y el `UPDATE` la exige. De dos a la vez gana una, y una que llega tarde no invalida un token que ya se enseñó. La otra recibe un 409. No es idempotente a propósito: repetir la respuesta obligaría a guardar el token.
- Si la respuesta se pierde, ese token no se recupera; la app vuelve a pedir la lista y lo cambia otra vez. Lo mismo al conectar.
- El plazo es de 30, 60 o 90 días, 1 año (365 días) o nunca, y vuelve a contar con cada token. Se guardan el plazo (`expires_in_days`) y la fecha (`expires_at`): uno se conserva al cambiarlo y la otra se compara en cada petición. Los de antes de esta regla no caducan.
- `/mcp` responde lo mismo a un token inventado, cambiado, caducado o desconectado: cuál de esos es, solo lo ve la persona en la app.
- Eliminar es una marca (`deleted_at`) y solo vale en uno desconectado. La fila se queda porque `assistant_changes` la nombra: lo que hizo conserva su nombre y se puede deshacer. Su `id` tampoco se vuelve a usar.

## Cuántas llamadas por minuto

Un asistente en un bucle, o un token filtrado, podría consultar sin freno o registrar muchas veces con claves distintas. Cada asistente puede llamar 60 herramientas cada 60 segundos; la llamada que pasa del límite responde `too_many_calls` como error de la herramienta, no como un 429 de HTTP, para que el modelo lo lea.

- Se cuenta con el binding de Rate Limiting de Workers (`MCP_RATE_LIMIT`). Es aproximado y cuenta aparte en cada ubicación de Cloudflare: basta para frenar un bucle, no sirve como cuota exacta. Una tabla en D1 daría la cuenta exacta, pero agregaría una escritura a cada consulta; un `Map` en memoria no sirve, porque cada instancia del Worker tendría el suyo.
- La llave es el `id` del asistente, no su token ni la IP: cambiar el token no reinicia la cuenta, y dos asistentes de la misma persona no se estorban.
- Cuenta toda llamada a una herramienta, también la que se rechaza por sus datos o por permiso. Conectarse y listar herramientas no cuentan.
- Se revisa antes de la herramienta: una llamada frenada no lee ni guarda nada, y un alta se repite después con la misma `idempotency_key`.
- Si el binding falla, la llamada pasa y el fallo queda en los logs: es un freno, no un permiso.
- El binding no se hereda entre ambientes en `wrangler.jsonc`, y cada uno lleva su `namespace_id`: comparten cuenta de Cloudflare, y con el mismo compartirían la cuenta de llamadas.
- 60 es provisional: se revisa con los logs de cada llamada (`mcp_tool_call`). Si en uso normal un asistente pasa de 30 por minuto, el límite sube al doble de ese máximo.

## Consecuencias

- Las herramientas llaman a los mismos servicios que las rutas. Reciben una `AssistantIdentity`, que no dice cómo se autenticó: OAuth se suma en `require-assistant.middleware.ts` sin tocarlas.
- Cada escritura guarda su cambio en `assistant_changes`, en el mismo `batch` y primero: él lleva las condiciones y la clave de idempotencia, y lo demás solo pide que él esté. Una condición nueva de `insertable` o `UPDATABLE` vale para los dos sin repetirla.
- La clave de idempotencia es del asistente, no el `id` del movimiento (ADR 0002): cubre también las correcciones, y una fecha omitida sigue siendo la misma petición pasada la medianoche.
- Deshacer compara el movimiento con la foto que dejó el cambio. Las fotos se comparan como texto, así que un campo nuevo de `movements` que se deba respetar va en `snapshotFields`, y las fotos ya guardadas necesitan una migración que lo agregue.
- Un asistente desconectado o eliminado conserva su fila, porque sus movimientos lo nombran. Quien liste asistentes filtra `deleted_at`; quien liste lo que hicieron, no.
- El índice único de `token_hash` no empieza por `user_id`, como los demás (ADR 0002): el token se busca antes de saber de quién es.
- Deshacer una corrección regresa también `updated_at`, porque la importación reconoce por él lo que la persona editó. Quien busque qué cambió desde cierta hora mira además `undone_at` (`undoneAfter`), como las pistas del cierre.
- La persona deshace desde la app con el mismo servicio que el asistente (`undoChange`), así que valen las mismas condiciones. También sirve con uno ya desconectado.
