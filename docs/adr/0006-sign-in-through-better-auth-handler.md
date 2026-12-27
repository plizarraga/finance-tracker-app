# La sesión pasa por el `handler` de Better Auth, con dos límites de intentos

Iniciar y cerrar sesión, cambiar la contraseña y todo lo de las passkeys que hace el plugin llaman al `handler` de Better Auth y no a `auth.api`, que sería más directo: solo el `handler` aplica el límite por IP. La API traduce su respuesta a su propia forma de error y le quita el cuerpo, que trae el token. Solo las opciones de una passkey conservan el suyo: es lo que el navegador necesita para crearla o usarla.

El límite por IP no frena a quien reparte los intentos entre muchas, así que hay otro por cuenta. Corre después, en `hooks.before`, y es más alto: una sola IP no puede dejar fuera a la persona dueña de la cuenta. Los dos se cuentan en D1.

Las passkeys solo llevan el límite por IP: al entrar con una no se escribe el correo, así que no se sabe de qué cuenta es el intento, y adivinar una firma no es como adivinar una contraseña. Ver la lista y eliminar una no llevan ninguno: piden sesión, como el resto de la app, y no pasan por el `handler`.

Crear una passkey pide haber entrado hace menos de 24 horas. La sesión dura 90 días, y sin eso quien tome un teléfono abierto podría dejarse una entrada propia. La persona se comprueba siempre (`userVerification: "required"`), al crear y al entrar, y el servidor rechaza la respuesta que no lo diga.

## Consecuencias

- El sitio de una passkey (`rpID`) es el host de la petición, igual que `origin`: cada ambiente tiene las suyas, y al cambiar de dominio dejan de servir. Como siguen en la base, la contraseña sola tampoco abre la app hasta borrarlas (ADR 0015).
- El plugin contesta distinto si no conoce la passkey, si venció el intento o si no se comprobó a la persona. La API da el mismo error en los tres casos.
- Una credencial que ya existe se rechaza igual si es de la misma persona o de otra.
- Una petición que ya frenó la IP no gasta los intentos de la cuenta.
- Bajar el límite por cuenta hasta el de la IP reabre ese bloqueo.

## Decidido, aún sin programar

Acordado el 27 de diciembre de 2026. Al programarlo, cada punto pasa a su lugar en este ADR y esta sección se borra.

- **30 días sin uso, no 90.** El uso la sigue extendiendo y no hay tope total: con uno, la app sacaría cada tanto a quien la usa a diario. Lo que cubre un teléfono perdido es poder cerrar su sesión desde otro lado.
- **Una pantalla «Sesiones», en Tú.** De cada una, el dispositivo, cuándo se entró y el último día de uso; la propia va marcada. Se cierra una o todas las demás, y no pide haber entrado hace poco: con un teléfono perdido tiene que ser rápido. No enseña IP ni ubicación, que en el celular cambian y confunden.
- **Cerrar las demás no toca asistentes ni passkeys.** Son accesos aparte, cada uno con su pantalla, y la confirmación lo dice. En el dispositivo cerrado, lo guardado se borra cuando la app se abre con internet, y lo que falta por enviar se queda, como al vencer (ADR 0011).
- **Conectar un asistente, cambiar su token o darle permiso de registrar pide haber entrado hace menos de 24 horas**, como crear una passkey: su token sigue sirviendo después de cerrar la sesión (ADR 0012). La app lo resuelve igual que ahí: cerrar sesión, entrar y regresar. Desconectarlo, quitarle el permiso, y ver o deshacer lo que hizo no lo piden.

Se descartó pedir Face ID cada vez que se abre la app: Registrar tiene que ser inmediato y el teléfono ya se bloquea solo. A cambio, con el teléfono prestado y desbloqueado los saldos se ven. También se descartó renovar la sesión sin salir: es más cómodo, pero agrega otra forma de entrar que cuidar para algo que se hace pocas veces al año.

Las sesiones ya abiertas pasan también a 30 días, contados desde su `updated_at`, con una migración que se publica junto con el cambio. Better Auth solo renueva una sesión, y su `updated_at`, cuando le quedan 29 días o menos: con el plazo de 90 tardarían unos 61 días en llegar ahí, y mientras tanto la pantalla enseñaría un último día de uso equivocado. A cambio, quien lleve más de 30 días sin abrir la app en un dispositivo tiene que volver a entrar ahí.
