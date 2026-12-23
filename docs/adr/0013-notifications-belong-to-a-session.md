# Los avisos son de una sesión y nunca llevan montos

El Worker avisa de cuatro cosas: plantillas que tocan, pago de la tarjeta de crédito, cierre de mes y lo que hacen los asistentes. Cada aviso lleva un título, una frase, la ruta que abre y un `tag`. Se ve con el dispositivo bloqueado, así que nunca trae montos ni notas; dice cuántas plantillas tocan, el nombre de la tarjeta de crédito o el del asistente. Avisar no registra ni cambia nada.

## Un dispositivo por sesión

`push_devices` tiene por llave el id de la sesión, con borrado en cascada. Cerrar sesión o cambiar la contraseña borra la fila, y una sesión vencida se descarta al enviar: no hay un segundo paso que alguien pueda olvidar. A cambio, cambiar la contraseña apaga los avisos también en el dispositivo desde el que se hizo, porque Better Auth le da una sesión nueva. La app los vuelve a activar.

Lo hace en silencio cada vez que el servidor confirma una sesión, si el permiso del navegador está dado y la persona no los apagó ahí. También sirve cuando el navegador cambió la suscripción, cuando el servidor ya la dio por vencida o cuando cambiaron las llaves: la vieja se sustituye. El permiso solo se pide al tocar el interruptor.

Al terminar la sesión, la app quita la suscripción del navegador y los avisos a la vista. Lo elegido en ese dispositivo sí se queda en `localStorage` (`notices-here`): encendido o apagado, y los primeros cuatro bytes del SHA-256 del correo. Sin eso, volver a entrar encendería lo que alguien apagó, o le activaría los avisos a otra persona. La huella distingue a dos personas y no dice el correo, aunque quien ya sospeche de uno puede compararlo. Solo se recuerda a la última que eligió: si otra los enciende ahí, la primera tiene que encenderlos de nuevo.

El índice único de `endpoint` y las llaves de `push_devices` y `pending_notices` no empiezan por `user_id`, como los demás (ADR 0002). La dirección es de un navegador, y si ahí entra otra persona deja de ser de la anterior; los avisos pendientes son del dispositivo y se van con él.

## Una vez al día

La tarea corre cada hora y atiende a los dispositivos que ya pasaron de las 9:00 en su zona. La primera vez del día decide de qué avisarle a cada uno: anota el día en `push_devices.decided_on`, aunque no haya nada, y guarda los avisos en `pending_notices`. Lo que aparece más tarde no avisa ese día; si no, una plantilla creada en la noche avisaría a las 22:00.

Antes de enviar, saca el aviso de `pending_notices`; solo lo manda quien lo sacó, aunque corran dos tareas a la vez. Si el envío falla lo devuelve, y la hora siguiente del mismo día lo intenta otra vez, con el texto de ese momento y solo si todavía aplica: no con el interruptor apagado, ni con el mes cerrado, la tarjeta de crédito pagada o las plantillas registradas.

- Si el Worker muere entre sacar un aviso y enviarlo, ese aviso se pierde. Se prefiere a repetirlo.
- Si el servicio push lo aceptó pero su respuesta no llegó, sale otra vez; con el mismo `tag`, el segundo sustituye al primero.
- Un dispositivo activado después de las 9:00 empieza al día siguiente. Sin eso, salir y volver a entrar repetiría lo ya avisado.
- En una zona con media hora de diferencia, el aviso sale a las 9:30.

## Envío propio, con WebCrypto

Cifrar (RFC 8291) y firmar (RFC 8292) son unas cien líneas en `core/web-push`, comprobadas con el ejemplo del RFC. Evita una dependencia que tendría en sus manos las llaves y los textos.

El navegador manda la dirección a la que el Worker hará peticiones, así que solo se aceptan los servicios push de Google, Apple, Mozilla y Windows, y no se siguen redirecciones. Un navegador con otro servicio necesita su dominio en `push-services.ts`.

Las llaves VAPID son secretos opcionales: sin ellas la app funciona y dice que los avisos no están disponibles. Cambiarlas deja sin avisos a todos los dispositivos hasta que los activen de nuevo.
