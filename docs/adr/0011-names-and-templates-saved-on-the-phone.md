# En el teléfono se guardan nombres, plantillas y lo que falta por enviar, nunca saldos ni historial

Registrar es lo primero que se ve y se abre muchas veces al día: esperar a la red cada vez la haría lenta, y sin red no serviría. La app guarda en `localStorage` los nombres de cuentas, las categorías y las plantillas, se pinta con eso y lo confirma en segundo plano. Lo que el ADR 0007 deja fuera sigue fuera: ningún saldo, historial ni correo queda ahí.

Lo que se registra desde Registrar se guarda primero en el teléfono y luego se manda (`features/templates/outbox`), siempre con el mismo `id`, el mismo contenido y la fecha en que se registró, hasta que el servidor contesta. Repetirlo es seguro por el ADR 0002 y la plantilla avanza una sola vez por el ADR 0004: no hizo falta cambiar la API. Lo demás (tarjeta, cierre, cuentas, catálogo, editar, borrar, y registrar desde esas pantallas) sigue pidiendo red.

## Cómo se envía

- Se intenta al abrir la app, al volver a ella y al volver la red; si falla, otra vez a los 15 s y luego cada vez más espaciado, hasta 5 min. No se usa Background Sync, porque iOS no lo tiene. Decide si la petición llegó, no `navigator.onLine`.
- Cada movimiento va en su propia llave, para que dos pestañas no se pisen, y se manda con un candado del navegador (Web Locks). Donde no hay candados, el `id` basta para no duplicar.
- Un corte detiene la vuelta; un 5xx deja ese para después y sigue con los demás; un 4xx lo aparta con su motivo, para corregirlo o quitarlo, y no se vuelve a mandar solo. Los 401, 408 y 429 no son un rechazo.
- Deshacer uno que ya se intentó mandar no basta con quitarlo del teléfono, porque pudo llegar: queda la marca de que falta borrarlo hasta que el servidor conteste.

## De quién es

Al vencer la sesión se borran los nombres y las plantillas, pero lo que falta por enviar se queda y la pantalla de entrada dice cuántos son, sin decir qué son. Junto se guarda el SHA-256 del correo: si entra la misma persona, se envía; si entra otra, se borra antes de mandar nada. Se descartó borrarlo al vencer (se perdía en silencio) y cifrarlo con la contraseña (habría que pedirla para registrar). Quien tenga el teléfono desbloqueado puede leerlo, igual que antes podía leer las plantillas.

Al cerrar la sesión a propósito se borra todo, y si falta algo por enviar se avisa antes.

## Consecuencias

- Lo guardado cuenta como viejo: se enseña y se vuelve a pedir. Si cambia su forma, se sube `VERSION` en `saved-data.ts` y lo anterior se ignora. Con lo que falta por enviar no se puede: un cambio de forma tiene que saber leer la anterior, porque el teléfono es la única copia.
- Los saldos no incluyen lo que falta por enviar. Las pantallas que enseñan saldos o movimientos lo dicen, en vez de sumarlo.
- Si el teléfono no deja guardar, se manda directo y un fallo se dice como error: no se promete enviarlo después.
- El pago de la tarjeta, las plantillas nuevas y lo que se registra desde otras pantallas no pasan por ahí, sino por `createOnce`: recuerda el alta que quedó sin respuesta para repetirla con el mismo `id`, solo ese día y hasta que venza la sesión. Dos altas idénticas el mismo día, la primera sin respuesta, se toman como la misma.
