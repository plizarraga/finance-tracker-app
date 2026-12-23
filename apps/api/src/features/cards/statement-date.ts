/*
 * `statementDateOf` de `contract`, en SQL, para que las sumas las haga la base; un test las compara. `date` y
 * `day` son expresiones.
 */
export const statementDateSql = (date: string, day: string) =>
  `date(${date}, 'start of month',
     CASE WHEN CAST(substr(${date}, 9) AS INTEGER) > ${day} THEN '+1 month' ELSE '+0 months' END,
     '+' || (${day} - 1) || ' days')`;

/** El corte en que cuenta la salida `m` de la tarjeta `a`: el que se le puso o el que le toca. */
export const EFFECTIVE_STATEMENT = `COALESCE(m.statement_date, ${statementDateSql("m.date", "a.statement_day")})`;

/** El límite de la tarjeta `a` que valía el día `date`. `?1` es el usuario. */
export const creditLimitSql = (date: string) =>
  `(SELECT l.cents FROM credit_limits l
    WHERE l.user_id = ?1 AND l.account_id = a.id AND l.from_date <= ${date}
    ORDER BY l.from_date DESC LIMIT 1)`;
