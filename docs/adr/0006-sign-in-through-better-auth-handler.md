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
