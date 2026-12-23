# Una plantilla con fecha avanza en el mismo `batch`, antes de insertar su movimiento

Registrar una plantilla con fecha hace dos escrituras: el movimiento y la siguiente fecha. Van en un solo `batch` y con la misma condición (`insertable`), así que pasan las dos o ninguna. La plantilla avanza primero porque, con el movimiento ya insertado, un alta nueva y una repetida se verían igual y la fecha avanzaría dos veces.

## Consecuencias

- La siguiente fecha se calcula en `contract` (`nextDueDate`) y en SQL (`template-schedule.ts`); un test las compara. Cambiar una obliga a cambiar la otra.
- `movements.template_id` no tiene llave foránea: borrar una plantilla no toca sus movimientos, que pueden apuntar a una que ya no existe.
- Borrar el movimiento regresa la plantilla a la fecha que tocaba, solo si nadie la movió después.
