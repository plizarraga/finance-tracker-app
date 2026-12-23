# Cerrar un mes congela lo anterior y guarda con qué cuadró

Un mes se cierra cuando todas las cuentas no archivadas cuadran, y cierra también todo lo anterior: un cambio en marzo movería el saldo de abril. Que una cuenta haya cuadrado antes nunca basta, así que la diferencia se recalcula en cada lectura y dentro del `UPDATE` que cierra.

Al cerrar se guarda en `closing_accounts.closed_cents` el saldo con el que cuadró cada cuenta. Es un comprobante del mes, no el saldo de la cuenta, que se sigue calculando (ADR 0001). Sin él, corregir después un límite de crédito cambiaría los números de un mes ya cerrado.

## Consecuencias

- Toda escritura que mueva saldos lleva `monthIsOpen` en su SQL (`closed-months.ts`), también al crear una cuenta o cambiar su apertura.
- Solo se reabre el último mes cerrado. Al reabrirlo, `closed_cents` vuelve a nulo y las respuestas se quedan.
- La importación se detiene si hay un mes cerrado, y lo comprueba en el mismo `batch` en el que escribe.
- Comparar el corte de una tarjeta y pasar compras de un corte a otro no llevan `monthIsOpen`, porque no mueven saldos: diciembre se cierra los primeros días de enero, y eso no debe impedir comparar el corte del 12 de diciembre. Agregar la compra que falta sí mueve el saldo, y con fecha en un mes cerrado se rechaza.
