# La sesión pasa por el `handler` de Better Auth, con dos límites de intentos

Iniciar y cerrar sesión y cambiar la contraseña llaman al `handler` de Better Auth y no a `auth.api`, que sería más directo: solo el `handler` aplica el límite por IP. La API traduce su respuesta a su propia forma de error y le quita el cuerpo, que trae el token.

El límite por IP no frena a quien reparte los intentos entre muchas, así que hay otro por cuenta. Corre después, en `hooks.before`, y es más alto: una sola IP no puede dejar fuera a la persona dueña de la cuenta. Los dos se cuentan en D1.

## Consecuencias

- Una petición que ya frenó la IP no gasta los intentos de la cuenta.
- Bajar el límite por cuenta hasta el de la IP reabre ese bloqueo.
