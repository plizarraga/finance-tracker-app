/*
 * `statementDateOf` de `contract`, en SQL, para que las sumas las haga la base; un test las compara. `date` y
 * `day` son expresiones.
 */
export const statementDateSql = (date: string, day: string) =>
  `date(${date}, 'start of month',
     CASE WHEN CAST(substr(${date}, 9) AS INTEGER) > ${day} THEN '+1 month' ELSE '+0 months' END,
     '+' || (${day} - 1) || ' days')`;

/** El corte que le toca por su fecha a la salida `m` de la tarjeta `a`. */
export const NATURAL_STATEMENT = statementDateSql("m.date", "a.statement_day");

/** El corte en que cuenta la salida `m` de la tarjeta `a`: el que se le puso o el que le toca. */
export const EFFECTIVE_STATEMENT = `COALESCE(m.statement_date, ${NATURAL_STATEMENT})`;
