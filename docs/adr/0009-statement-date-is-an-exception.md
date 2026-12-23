# El corte de una compra se calcula; solo se guarda la excepción

Una compra entra en el primer corte en o después de su fecha. A veces el banco la deja en proceso y la cobra en el siguiente: solo entonces se guarda el corte en `movements.statement_date`. Guardarlo en todas las compras obligaría a reescribirlas al corregir una fecha o el día de corte, y no diría cuáles movió la persona.

## Consecuencias

- El corte se calcula en `contract` (`statementDateOf`) y en SQL (`statement-date.ts`); un test los compara. Cambiar uno obliga a cambiar el otro.
- El corte actual es el último ya pasado: el de hoy todavía recibe compras. El servidor solo sabe la hora UTC, así que el cliente manda su día local en `today`; `contract` acepta un día de diferencia.
- Pasar una compra a otro corte no toca `updated_at`: la importación creería que el movimiento se editó en la app y se detendría. Al repetirla, la excepción vuelve a cada compra que conserve fecha y cuenta.
- Cambiar el día de corte de una tarjeta no mueve las excepciones ya guardadas: quedan en una fecha que ya no es de corte.
