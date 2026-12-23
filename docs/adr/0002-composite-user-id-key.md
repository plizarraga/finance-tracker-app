# Llave `(user_id, id)` y el `id` lo puede poner el cliente

Las tablas de la app usan `(user_id, id)` como llave primaria, y sus llaves foráneas incluyen `user_id`: la base misma impide apuntar a algo de otra persona, aunque una consulta olvide comprobarlo. El `id` del cliente es también la clave de idempotencia de cada alta; con una llave solo sobre `id`, un choque revelaría que otra persona ya lo usa.

## Consecuencias

- Repetir un alta con el mismo `id` y el mismo contenido devuelve lo que ya existe; con otro contenido responde `id_already_used`.
- `user_id` es la primera columna de cada índice. Las tablas internas de Better Auth siguen su propio esquema.
