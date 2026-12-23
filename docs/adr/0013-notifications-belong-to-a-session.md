# Los avisos son de una sesión y nunca llevan montos

El Worker avisa de cuatro cosas: plantillas que tocan, pago de la tarjeta, cierre de mes y lo que hacen los asistentes. Cada aviso lleva un título, una frase, la ruta que abre y un `tag`. Se ve con el teléfono bloqueado, así que nunca trae montos ni notas; dice cuántas plantillas tocan, el nombre de la cuenta de crédito o el del asistente. Avisar no registra ni cambia nada.

## Un dispositivo por sesión

`push_devices` tiene por llave el id de la sesión, con borrado en cascada. Cerrar sesión o cambiar la contraseña borra la fila, y una sesión vencida se descarta al enviar: no hay un segundo paso que alguien pueda olvidar. A cambio, cambiar la contraseña apaga los avisos también en el teléfono desde el que se hizo, porque Better Auth le da una sesión nueva. La app los vuelve a activar.

El índice único de `endpoint` y la llave no empiezan por `user_id`, como los demás (ADR 0002): la dirección es de un navegador, y si ahí entra otra persona deja de ser de la anterior.

## Una vez al día

La tarea corre cada hora y atiende a los dispositivos que ya pasaron de las 9:00 en su zona. Antes de enviar aparta el aviso en `daily_notices_sent`; solo lo manda quien lo apartó, aunque corran dos a la vez. Si el envío falla lo suelta, y la hora siguiente del mismo día lo intenta otra vez.

- Si el Worker muere entre apartar y enviar, ese aviso se pierde. Se prefiere a repetirlo.
- Si el servicio push lo aceptó pero su respuesta no llegó, sale otra vez; con el mismo `tag`, el segundo sustituye al primero.
- Un dispositivo activado después de las 9:00 empieza al día siguiente. Sin eso, salir y volver a entrar repetiría lo ya avisado.
- En una zona con media hora de diferencia, el aviso sale a las 9:30.

## Envío propio, con WebCrypto

Cifrar (RFC 8291) y firmar (RFC 8292) son unas cien líneas en `core/web-push`, comprobadas con el ejemplo del RFC. Evita una dependencia que tendría en sus manos las llaves y los textos.

El navegador manda la dirección a la que el Worker hará peticiones, así que solo se aceptan los servicios push de Google, Apple, Mozilla y Windows, y no se siguen redirecciones. Un navegador con otro servicio necesita su dominio en `push-services.ts`.

Las llaves VAPID son secretos opcionales: sin ellas la app funciona y dice que los avisos no están disponibles. Cambiarlas deja sin avisos a todos los dispositivos hasta que los activen de nuevo.
