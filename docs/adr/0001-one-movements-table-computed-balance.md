# Una sola tabla de movimientos y el saldo siempre calculado

Gastos, ingresos, transferencias y ajustes viven en `movements`, y el saldo sale de sumarlos desde la apertura de la cuenta; ninguna columna lo guarda. Un saldo guardado sería más rápido de leer, pero cada alta, edición, borrado o importación tendría que corregirlo, y un olvido lo dejaría mal sin que nadie lo note.

## Consecuencias

- La suma la hace la base con índices que cubren la consulta. Las pruebas `*.plans.test.ts` fallan si una consulta recorre la tabla completa, y `pnpm --filter api db:measure` mide con 50,000 movimientos.
- Una transferencia es una fila con dos cuentas, no dos filas que haya que mantener iguales. Comprar con tarjeta es un gasto y pagarla, una transferencia: así el gasto no se cuenta dos veces.
- Un movimiento anterior a la apertura es de solo lectura, y la apertura no se mueve si algún movimiento cambiaría de lado.
