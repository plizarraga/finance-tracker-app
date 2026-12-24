# En el teléfono se guardan nombres, plantillas, la foto de perfil y lo que falta por enviar, nunca saldos ni historial

Registrar es lo primero que se ve y se abre muchas veces al día: esperar a la red cada vez la haría lenta, y sin red no serviría. La app guarda en `localStorage` los nombres de cuentas, las categorías y las plantillas, se pinta con eso y lo confirma en segundo plano. Van también el nombre de la persona y su foto de perfil, para que la pestaña de Preferencias no cambie al abrir ni se quede vacía sin red. Lo que el ADR 0007 deja fuera sigue fuera: ningún saldo, historial ni correo queda ahí.

Lo que se registra desde Registrar se guarda primero en el teléfono y luego se manda (`features/templates/outbox`), siempre con el mismo `id`, el mismo contenido y la fecha en que se registró, hasta que el servidor contesta. Repetirlo es seguro por el ADR 0002 y la plantilla avanza una sola vez por el ADR 0004: no hizo falta cambiar la API. Lo demás (tarjeta, cierre, cuentas, catálogo, editar, borrar, y registrar desde esas pantallas) sigue pidiendo red.

## Cómo se envía

- Se intenta al abrir la app, al volver a ella y al volver la red; si falla, otra vez a los 15 s y luego cada vez más espaciado, hasta 5 min. No se usa Background Sync, porque iOS no lo tiene. Decide si la petición llegó, no `navigator.onLine`.
- Cada movimiento va en su propia llave, para que dos pestañas no se pisen, y se manda con un candado del navegador (Web Locks). Donde no hay candados, el `id` basta para no duplicar.
- Un corte detiene la vuelta; un 5xx deja ese para después y sigue con los demás; un 4xx lo aparta con su motivo, para corregirlo o quitarlo, y no se vuelve a mandar solo. Los 401, 408 y 429 no son un rechazo.
- Las fechas de una misma plantilla llegan en orden: si una no ha llegado, las siguientes de esa plantilla esperan y lo demás sigue. También esperan si la primera no se aceptó, hasta que la persona la corrija o la quite; si entrara antes la segunda, la plantilla ya no avanzaría. Solo no esperan cuando no se aceptó porque esa fecha ya estaba registrada.
- Deshacer uno que ya se intentó mandar no basta con quitarlo del teléfono, porque pudo llegar: queda la marca de que falta borrarlo hasta que el servidor conteste.
- Uno que se ve en Movimientos ya llegó: al borrarlo ahí deja también de estar por enviarse, y si iba en camino se espera a que termine. Editarlo no necesita nada: el reintento repite un `id` con otro contenido, el servidor contesta que ya existe y queda lo editado.

## De quién es

Al vencer la sesión se borran los nombres, las plantillas y la foto, pero lo que falta por enviar se queda y la pantalla de entrada dice cuántos son, sin decir qué son. Junto se guarda el SHA-256 del correo: si entra la misma persona, se envía; si entra otra, se borra antes de mandar nada. Se descartó borrarlo al vencer (se perdía en silencio) y cifrarlo con la contraseña (habría que pedirla para registrar). Si se registró sin haber confirmado la sesión, no se sabe de quién es. Es de la sesión que ya estaba abierta cuando esta se confirma; si en cambio hay que iniciarla, se borra al entrar quien sea, y la pantalla de entrada lo dice en vez de prometer que se enviará. Quien tenga el teléfono desbloqueado puede leerlo, igual que antes podía leer las plantillas.

Al cerrar la sesión a propósito se borra todo, y si falta algo por enviar se avisa antes.

## La foto de perfil

La foto se guarda como dirección `data:`, junto con lo demás, y no en la caché del service worker: este no guarda nada de la API (ADR 0007), y la CSP no permite `blob:`. Pesa a lo más 88 KB ya convertida, casi siempre menos de 30. Es lo que más ocupa y lo que menos importa: si con ella no cabe, se guarda lo demás sin ella, y si llega a faltar o a estar dañada, se ven las iniciales.

## Consecuencias

- Lo guardado cuenta como viejo: se enseña y se vuelve a pedir. Si cambia su forma, se sube `VERSION` en `saved-data.ts` y lo anterior se ignora. Con lo que falta por enviar no se puede: un cambio de forma tiene que saber leer la anterior, porque el teléfono es la única copia.
- Al cerrar la sesión o al vencer se borra todo, también lo que estaba en memoria: puede entrar otra persona. Queda lo que falta por enviar, si la sesión venció, y lo que eligió sobre los avisos la última persona que los encendió o apagó en ese dispositivo, con una huella de su correo: un seudónimo, no un dato anónimo (ADR 0013).
- Los saldos no incluyen lo que falta por enviar. Las pantallas que enseñan saldos o movimientos lo dicen, en vez de sumarlo.
- Si el teléfono no deja guardar, se manda directo y un fallo se dice como error: no se promete enviarlo después. Si lo que no cabe es un cambio de algo que ya estaba guardado, vale en memoria mientras la app siga abierta. Deshacer siempre cabe, porque la marca va escrita desde el principio; el motivo de un rechazo puede no caber, y entonces se vuelve a preguntar al abrir la app, una vez.
- Límite conocido: si la respuesta se perdió y el movimiento se borra desde otro teléfono o por un asistente antes del reintento, este teléfono no se entera y lo vuelve a crear.
- El pago de la tarjeta, las plantillas nuevas y lo que se registra desde otras pantallas no pasan por ahí, sino por `createOnce`: recuerda el alta que quedó sin respuesta para repetirla con el mismo `id`, solo ese día y hasta que venza la sesión. Dos altas idénticas el mismo día, la primera sin respuesta, se toman como la misma. Su llave (`unsaved`) sigue en uso y no es una versión vieja de lo que falta por enviar. Lo que Registrar haya dejado ahí antes de este cambio no se migra: vence ese mismo día.
