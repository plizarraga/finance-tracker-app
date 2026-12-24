# Los avisos son de una sesión y nunca llevan montos

El Worker avisa de cuatro cosas: plantillas que tocan, pago de la tarjeta de crédito, cierre de mes y lo que hacen los asistentes. Cada aviso lleva un título, una frase, la dirección que abre y un `tag`. Se ve con el dispositivo bloqueado, así que nunca trae montos ni notas; dice cuántas plantillas tocan, el nombre de la tarjeta de crédito o el del asistente. Avisar no registra ni cambia nada.

## Un dispositivo por sesión

`push_devices` tiene por llave el id de la sesión, con borrado en cascada. Cerrar sesión o cambiar la contraseña borra la fila, y una sesión vencida se descarta al enviar: no hay un segundo paso que alguien pueda olvidar. A cambio, cambiar la contraseña apaga los avisos también en el dispositivo desde el que se hizo, porque Better Auth le da una sesión nueva. La app los vuelve a activar.

Lo hace en silencio cada vez que el servidor confirma una sesión, si el permiso del navegador está dado y la misma persona los dejó encendidos en ese dispositivo. Si nadie ha elegido nada ahí, no activa nada. También sirve cuando el navegador cambió la suscripción, cuando el servidor ya la dio por vencida o cuando cambiaron las llaves: la vieja se sustituye. El permiso solo se pide al tocar el interruptor.

Al terminar la sesión, la app quita la suscripción del navegador y los avisos a la vista. En `localStorage` (`notices-here`) se queda lo que eligió la última persona que tocó el interruptor, lo encendiera o lo apagara, y los primeros cuatro bytes del SHA-256 de su correo. Sin eso, volver a entrar encendería lo que alguien apagó, o le activaría los avisos a otra persona. La huella es un seudónimo sin sal, no un dato anónimo: no dice el correo, pero quien ya sospeche de uno puede comprobarlo. Como solo se recuerda a una persona, si otra los enciende o los apaga ahí, la primera tiene que encenderlos de nuevo.

Apagarlos se anota antes de pedirlo: si se pierde la respuesta, el dispositivo puede seguir activo y la pantalla lo dice, pero no se vuelve a encender solo. El interruptor solo sale encendido si el servidor lo tiene activo y además aquí hay permiso y una suscripción con la llave actual.

El dispositivo se guarda en la sesión que traiga la petición, y otra pestaña pudo cambiarla. Por eso la app confirma de quién es justo antes de guardarlo y otra vez después; si cambió, lo quita. Si después de guardarlo no lo puede saber, porque no hay red o el servidor falla, depende: al encenderlo con el interruptor o activarlo en silencio por primera vez, también lo quita; al renovar en silencio uno que el servidor ya tenía activo, lo deja, pero solo si el servidor tiene esa suscripción con seguridad, porque es la misma de antes o porque contestó que la guardó; una nueva que se quedó sin respuesta se quita. Quitar el que ya estaba apagaría por un corte los avisos que ya llegaban, y sin avisos quizá la persona no abra la app, que es lo que los reactiva. El riesgo aceptado: si otra persona entra en otra pestaña en ese instante y además se pierde la respuesta, el dispositivo queda activo para ella.

Entre guardarlo y quitarlo queda un instante en que el dispositivo es de la otra persona, y se alarga si la pestaña se cierra ahí. Cerrarlo del todo tocaría a la API, que tendría que rechazar el dispositivo si la sesión no es de quien se espera.

La app se pinta antes de que el servidor confirme la sesión. Si el interruptor se toca en ese hueco, espera la confirmación y luego guarda; si no llega, no cambia nada y lo dice. Con una sesión ya confirmada, no se vuelve a pedir para saber quién tocó, porque podría contestar otra persona: vale quien estaba al tocar, y al encender se comprueba que la sesión siga siendo suya.

El índice único de `endpoint` y las llaves de `push_devices` y `pending_notices` no empiezan por `user_id`, como los demás (ADR 0002). La dirección es de un navegador, y si ahí entra otra persona deja de ser de la anterior; los avisos pendientes son del dispositivo y se van con él.

## Una vez al día

La tarea corre cada hora y atiende a los dispositivos que ya pasaron de las 9:00 en su zona. La primera vez del día decide de qué avisarle a cada uno: anota el día en `push_devices.decided_on`, aunque no haya nada, y guarda los avisos en `pending_notices`. Lo que aparece más tarde no avisa ese día; si no, una plantilla creada en la noche avisaría a las 22:00.

Antes de enviar, saca el aviso de `pending_notices`; solo lo manda quien lo sacó, aunque corran dos tareas a la vez. Si el envío falla lo devuelve, y la hora siguiente del mismo día lo intenta otra vez, con el texto de ese momento y solo si todavía aplica: no con el interruptor apagado, ni con el mes cerrado, la tarjeta de crédito pagada o las plantillas registradas.

- Si el Worker muere entre sacar un aviso y enviarlo, ese aviso se pierde. Se prefiere a repetirlo.
- Si el servicio push lo aceptó pero su respuesta no llegó, sale otra vez; con el mismo `tag`, el segundo sustituye al primero.
- Un dispositivo activado después de las 9:00 empieza al día siguiente. Sin eso, salir y volver a entrar repetiría lo ya avisado.
- En una zona con media hora de diferencia, el aviso sale a las 9:30.

## El navegador abre la dirección

El mensaje es un push declarativo (`web_push: 8030`): el navegador que lo entiende enseña el aviso y, al tocarlo, abre su dirección él mismo. Antes todo pasaba por el service worker, y en un iPhone tocar el aviso enfocaba la app sin llevarla a su pantalla: hay reportes de que ahí `WindowClient.navigate()` no navega después de `focus()` (WebKit 263687 y 268797).

- El `push` también le llega al service worker. Si trae `notification`, el navegador ya lo entendió y el service worker no enseña nada: el suyo sustituiría al declarativo y el toque volvería a fallar. Si no, lee el mismo mensaje y lo enseña él.
- La dirección tiene que ser completa. El origen sale de `VAPID_SUBJECT`, que ya es el de la app en cada ambiente, porque la tarea de cada hora no tiene petición. Si no coincide, los avisos abren otro sitio.
- Donde navega el navegador, tocar un aviso con la app ya en esa pantalla puede recargarla y perder lo que se escribía. El service worker, en cambio, solo la enfoca.

## El número en el ícono viaja con los avisos

El ícono de la app instalada lleva la misma burbuja que Registrar: cuántas plantillas tocan, el día del dispositivo. Solo en los dispositivos con avisos y con el de plantillas encendido, porque iOS pide el mismo permiso y así no hace falta otro interruptor. No es un monto ni una nota: no rompe la regla de lo que se ve con el dispositivo bloqueado.

Lo pone la app al usarla, y lo trae cualquier aviso. No se manda un push solo para actualizarlo, porque cada push tiene que enseñar un aviso: con la app cerrada puede quedarse atrasado. Se borra con cero, al cerrar la sesión y al apagar los avisos del dispositivo o el de plantillas. Este último vale en todos los dispositivos, pero los demás no lo borran hasta que se abre la app en ellos.

- «Cero» no es «no se sabe»: mientras las plantillas o los avisos cargan, o si fallan sin datos, la app no toca el ícono. Borraría un número correcto que puso un aviso.
- Lo registrado sin conexión solo lo descuenta la app. Un aviso cuenta lo que hay en el servidor, y la app lo corrige al volver a ella.
- `app_badge` va dos veces en el mensaje, arriba y dentro de `notification`: el código de WebKit lo lee arriba y su documentación lo pone dentro. Siempre es un entero de cero en adelante, o no va: con otro valor, también `null`, WebKit rechaza el mensaje entero y no saldría el aviso. Falta confirmar en un iPhone cuál usa.
- Como con el aviso, si el navegador entendió el mensaje, el número lo pone él; si no, el service worker. Uno ilegible se ignora y el aviso se enseña igual.
- Si contar falla al avisar de un asistente o al mandar el de prueba, el aviso sale sin número. En la tarea del día esa cuenta decide también si hay aviso de plantillas: si falla, no se decide nada y lo intenta la hora siguiente.

## Envío propio, con WebCrypto

Cifrar (RFC 8291) y firmar (RFC 8292) son unas cien líneas en `core/web-push`, comprobadas con el ejemplo del RFC. Evita una dependencia que tendría en sus manos las llaves y los textos.

El navegador manda la dirección a la que el Worker hará peticiones, así que solo se aceptan los servicios push de Google, Apple, Mozilla y Windows, y no se siguen redirecciones. Un navegador con otro servicio necesita su dominio en `push-services.ts`.

Las llaves VAPID son secretos opcionales: sin ellas la app funciona y dice que los avisos no están disponibles. Cambiarlas deja sin avisos a todos los dispositivos hasta que los activen de nuevo.
