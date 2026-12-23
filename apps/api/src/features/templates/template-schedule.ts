/*
 * `nextDueDate` de `contract`, en SQL: así la fecha avanza dentro del mismo `batch` que el movimiento, con la
 * repetición que la plantilla tenga en ese momento. `row` es un alias con sus columnas y `dueDate`, la
 * expresión de una fecha.
 */

/** El día elegido, `months` meses después; si se pasa del mes, su último día. */
const scheduledDateSql = (row: string, dueDate: string, months: string) =>
  `min(
    date(${dueDate}, 'start of month', '+' || ${months} || ' months',
      '+' || (${row}.anchor_day - 1) || ' days'),
    date(${dueDate}, 'start of month', '+' || (${months} + 1) || ' months', '-1 day'))`;

export const nextDueDateSql = (row: string, dueDate: string) =>
  scheduledDateSql(row, dueDate, `${row}.repeat_months`);

/**
 * `next_date` es justo la que sigue a `dueDate`, y `dueDate` cae en el día elegido. Sin lo segundo, pasar la
 * fecha del 28 al 15 del mismo mes parecería no haberla movido: el 15 también sigue al 31 anterior.
 */
export const followsDueDateSql = (row: string, dueDate: string) =>
  `(${row}.next_date = ${nextDueDateSql(row, dueDate)}
    AND ${dueDate} = ${scheduledDateSql(row, dueDate, "0")})`;
