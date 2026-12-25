# Con una passkey, la contraseña sola ya no abre la app

En cuanto la cuenta tiene una passkey, iniciar sesión con correo y contraseña se rechaza con `passkey_required`. Sin ninguna, la contraseña funciona como siempre. Una passkey no se puede adivinar, repetir en otro sitio ni escribir en una página falsa; si la contraseña siguiera abriendo la app, la cuenta sería tan débil como ella.

La regla vive en el servidor, en `databaseHooks.session.create.before` de Better Auth y solo para la ruta de la contraseña. Corre después de comprobarla y antes de guardar la sesión: el rechazo no deja fila ni cookie, y con una contraseña equivocada la respuesta es la misma tenga o no passkeys la cuenta. En `hooks.before` aún no se sabe si la contraseña es correcta, y en `hooks.after` la sesión ya existe.

Si la persona pierde todas sus passkeys, `pnpm passkeys:reset <ambiente>` las borra desde la terminal y su contraseña vuelve a abrir la app. Quien puede correrlo ya tiene acceso a la base.

Se descartó:

- Pedir la contraseña y además la passkey: la passkey ya comprueba el dispositivo y a la persona, y la contraseña solo agregaría un paso.
- Códigos de recuperación: son otro secreto que guardar y otra entrada que proteger, para una app de una persona que tiene la terminal.
- Dejar la contraseña como alternativa: quien la consiga entra igual, y la passkey no protege nada.

## Consecuencias

- Sin passkeys y sin acceso a la terminal no hay forma de entrar. Por eso la última no se puede eliminar en la app, y conviene tener dos en lugares distintos.
- Si además se olvidó la contraseña, `passkeys:reset` no basta, y no hay un comando para cambiarla.
- Al cambiar de dominio las passkeys dejan de servir (ADR 0006), pero siguen en la base y bloquean la contraseña: hay que borrarlas con el comando.
- Las sesiones abiertas siguen abiertas, también al crear la primera. Cambiar la contraseña crea otra sesión y sigue funcionando, porque pide una abierta. Los asistentes usan su token (ADR 0012) y no cambian.
- El rechazo cuenta como intento en los dos límites y no pone en cero el de la cuenta: solo entrar lo hace. Entrar con passkey no pasa por el de la cuenta, así que ese bloqueo no la detiene.
- El comando usa SQL directo, que no pasa por la bitácora (ADR 0014).
- Depende de que Better Auth cree la sesión después de comprobar la contraseña. Si una versión nueva cambia el orden o la ruta, fallan las pruebas de `auth.passkey-required.test.ts`.
- La regla se lee antes de guardar la sesión, y no dentro de la misma sentencia como pide el ADR 0003, porque la sesión la escribe Better Auth. Si la primera passkey se crea justo en medio, queda una sesión abierta, igual que si se hubiera entrado un instante antes.
