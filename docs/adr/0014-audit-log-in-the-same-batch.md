# La bitácora se escribe en el mismo `batch`, comparando antes y después

`audit_logs` guarda quién cambió qué: la persona, un asistente o la importación, la acción, el objeto y cómo era antes y después. Cubre movimientos, cuentas, categorías, plantillas, límites y cortes de la tarjeta, cierres de mes, asistentes y passkeys. Quién hizo un cambio vive ahí y no en un `updated_by`, que solo recordaría al último.

`auditedBatch` (`core/audit`) recibe las sentencias de una escritura y las rodea en un solo `batch`: antes anota cómo está cada objeto en `audit_drafts`, después lo compara con lo que quedó y agrega una fila por cada uno que cambió. Un rechazo, un reintento o un guardado igual no cambian nada, así que no dejan fila sin que nadie tenga que acordarse.

Se descartó:

- Leer antes en JavaScript y escribir después: otra petición cabe en medio (ADR 0003).
- Repetir en la bitácora las condiciones de cada escritura, o mirar `changes()`: lo primero se separa con el tiempo, y lo segundo cuenta también la fila que se guardó igual.
- Triggers en cada tabla: no saben quién hace el cambio, y se pierden al rehacer la tabla.
- Usar `assistant_changes`: de él depende «Deshacer», solo cubre a los asistentes y sus filas se actualizan.

## Consecuencias

- Dos triggers rechazan `UPDATE` y `DELETE`. Solo se borra junto con la persona, por la cascada de `user`. Drizzle no los conoce: rehacer la tabla los pierde y hay que volver a crearlos. `INSERT OR REPLACE` borra sin pasar por ellos; nunca se usa ahí.
- Las acciones son una lista cerrada en TypeScript, no un `CHECK`: sumar una obligaría a rehacer la tabla.
- Lo derivado no deja fila: que registrar un movimiento avance la fecha de su plantilla, o que borrarlo o deshacerlo la regrese (ADR 0004), que renombrar rehaga el texto de búsqueda (ADR 0005) o que la primera respuesta cree el mes. Se deduce de la fila que lo causó.
- Un token se nombra por su número de versión y su caducidad, nunca por él ni por su hash. Tampoco se guardan contraseñas ni correos. Los nombres y las notas sí quedan, también después de borrar el movimiento.
- Cuándo se usó por última vez un asistente queda fuera: cambia solo, con cada uso, y nadie lo edita.
- El alta de una passkey la escribiría el plugin de Better Auth por su cuenta. `withAuditedPasskeys` envuelve su adaptador y la hace pasar por `auditedBatch`; si una versión nueva del plugin la guardara de otro modo, fallan las pruebas de la bitácora. Se anotan el dispositivo y el tipo de administrador (su AAGUID), nunca la llave ni el id de la credencial. El contador que cambia con cada uso queda fuera.
- Eliminar un asistente deja un borrado, aunque su fila siga en `assistants`.
- En la importación, archivar sale como una corrección, y corregir un monto en Notion, como un borrado y un alta, porque el id sale del contenido (ADR 0008).
- Los datos de demostración y lo que se escriba con SQL directo no pasan por la bitácora.
- Registrar un movimiento pasa de dos sentencias a cinco en el mismo viaje a la base. El costo no crece con los movimientos guardados.
- No hay pantalla ni ruta que la lea, ni un plazo para borrarla.
- Las columnas de fecha que se agregaron a las tablas que no las tenían aceptan nulo, que es «no se sabe»: la fila es anterior, o la escribió el Worker de antes entre migrar y publicar. Lo que ese Worker cambia en ese rato tampoco queda en la bitácora.
