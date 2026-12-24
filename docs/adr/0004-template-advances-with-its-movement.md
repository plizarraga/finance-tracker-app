# Una plantilla con fecha avanza en el mismo `batch`, antes de insertar su movimiento

Registrar una plantilla con fecha hace dos escrituras: el movimiento y la siguiente fecha. Van en un solo `batch` y con la misma condición (`insertable`), así que pasan las dos o ninguna. La plantilla avanza primero porque, con el movimiento ya insertado, un alta nueva y una repetida se verían igual y la fecha avanzaría dos veces.

## Qué fecha cumple

La plantilla solo avanza si el movimiento trae en `templateDueDate` la fecha que tocaba. Quien registra la decide en ese momento, con el día de hoy de la persona (`coveredDate`, en `contract`), igual en la app que con un asistente:

- Si ya tocaba o faltan 7 días o menos, cuenta como la de esa fecha.
- Si falta más, no cuenta, salvo que la persona lo diga: una opción en el formulario o `for_next_date` en `record_with_template`.

El movimiento conserva el día en que se hizo. La API no aplica la regla de los 7 días, porque lo registrado sin conexión puede llegar días después: acepta cualquier fecha que no esté ya registrada, y la plantilla solo avanza si es la que toca.

## Consecuencias

- La siguiente fecha se calcula en `contract` (`nextDueDate`) y en SQL (`template-schedule.ts`); un test las compara. Cambiar una obliga a cambiar la otra.
- `movements.template_id` no tiene llave foránea: borrar una plantilla no toca sus movimientos, que pueden apuntar a una que ya no existe.
- Borrar el movimiento regresa la plantilla a la fecha que tocaba, solo si nadie la movió después.
