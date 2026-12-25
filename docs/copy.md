# Textos de la app

Cómo se escribe lo que ve la persona: pantallas, avisos, errores y lo que le llega por un asistente. Las palabras del dominio (cuenta, corte, saldo, cuadrar…) están en [`GLOSSARY.md`](../GLOSSARY.md) y se usan tal cual. Los ejemplos son inventados.

## Tono

- De tú, en presente y corto: una idea por frase.
- Dice qué pasó y qué hacer: «La fecha aún no llega. Elige hoy o un día anterior.»
- Para lo que viene, «va a»: «Se va a enviar solo», no «Se enviará solo».
- «Aún», no «todavía». «La app», no «la aplicación»; por su nombre, «Finanzas». «Ícono», con acento.
- No culpa a la persona ni explica el sistema: nada de códigos ni palabras técnicas, salvo «token» y «passkey».

## Verbos

El mismo acto lleva el mismo verbo en el botón, la confirmación y el resultado.

| Verbo | Cuándo | Ejemplo |
| --- | --- | --- |
| **Registrar** | Ir a dar de alta un movimiento, o hacerlo con lo que la app ya calculó | «Registrar la que falta», «Registrar ajuste» |
| **Guardar** | El botón de un formulario, y su resultado | «Guardar» → «Café guardado», «No se guardó Café.» |
| **Nueva, Nuevo** | El botón que abre un alta de lo demás, y el título de esa pantalla | «Nueva cuenta», «Nueva plantilla» |
| **Crear** | Lo mismo, dentro de una frase | «Crea la primera» |
| **Capturar** | Escribir un dato que dice el banco de la tarjeta | «Capturar el límite» |
| **Editar** | Abrir una cuenta, una plantilla o la foto para cambiarla | «Editar cuenta» |
| **Corregir** | Arreglar un movimiento que quedó mal | «Corregir movimiento» |
| **Cambiar** | Poner un valor en lugar de otro | «Cambiar token» |
| **Borrar** | Quitar un movimiento o una plantilla. También vaciar un campo | «Borrar gasto», «Borrar búsqueda» |
| **Eliminar** | Sacar de la lista un asistente ya desconectado o una passkey, sin poder recuperarlos | «Eliminar», «Eliminar passkey» |
| **Quitar** | Retirar algo de donde está: la foto, una plantilla de arriba, lo que está por enviar | «Quitar foto», «Quitar de arriba» |
| **Desconectar** | Que un asistente ya no entre. Su par es «Conectar» | «Desconectar» |
| **Deshacer** | Revertir lo recién hecho, o lo que hizo un asistente | «Deshacer» |
| **Reintentar** | El botón que repite lo que falló. En una frase, «Vuelve a intentar» | «Reintentar» |

«Agregar» no se usa para las altas; solo al citar el botón del teléfono, «Agregar a inicio».

## Pares

- **Archivar** / **Restaurar**: cuentas y categorías.
- **Activar** / **Desactivar**: los avisos. «Encender» solo se dice del interruptor que permite escribir a un asistente.
- **Cerrar** / **Reabrir**: un mes.
- **Fijar arriba** / **Quitar de arriba**: una plantilla.
- **Ingresos** / **Gastos**, y su diferencia, **Balance**. De una cuenta se dice **Saldo**.
- **Sale de** / **A dónde va**: las cuentas de una transferencia. En el CSV, «Cuenta» y «Cuenta de destino».
- **Por enviar** / **No se pudo enviar**: lo que espera y lo que el servidor no aceptó.

## Mensajes

| Momento | Forma | Ejemplo |
| --- | --- | --- |
| En curso | Gerundio y «…» | «Guardando…» |
| Salió bien | Sin punto | «Se borró «Café»» |
| Falló | «No se…», con punto; después la causa y qué hacer | «No se borró «Café». No hay conexión. Revisa tu internet y vuelve a intentar.» |
| Falta un dato | Qué hacer, junto al campo | «Elige una cuenta.», «Escribe un monto, como 1,250.50.» |
| Confirmación | «¿Verbo «Nombre»?», la consecuencia y un botón con el mismo verbo | «¿Borrar «Café»?» · «Deja de contar en el saldo de «Efectivo» y en tus sumas.» · «Borrar gasto» |
| Aquí no se puede | Por qué, y dónde sí | «Tu cuenta entra con passkey y este navegador no puede usarlas. Abre la app en otro.» |
| Vacío | «Aún no hay…» y, si ayuda, qué va a aparecer | «Aún no hay movimientos» · «Aquí vas a ver lo que registres.» |
| Búsqueda sin resultados | «Nada coincide con «…»» | «Nada coincide con «cafe».» |
| Dirección sin nada | «Esta… no existe» | «Esta plantilla no existe» |
| Sin red | «Sin conexión», solo si no hubo respuesta. Si el servidor respondió con un error, «No se pudo…» | «Sin conexión. 2 se van a enviar después.» |

## Formatos

- **Punto final**: lo llevan los errores, las consecuencias y las frases completas de ayuda. No lo llevan títulos, botones, etiquetas, el detalle de una fila ni un aviso de éxito.
- **Mayúsculas**: solo la primera letra y los nombres propios. «Cuentas y categorías».
- **Comillas**: «». Van en un nombre que puso la persona dentro de una frase o de un título («Pago de «Tarjeta Azul»»), en lo que buscó y al citar un botón. No van si el nombre está solo (un título, el texto de una fila), en «Café guardado» y «No se guardó Café.», ni en las etiquetas para el lector de pantalla.
- **Monto**: «$1,234.50». El negativo lleva «−» (U+2212), no un guion: «−$300.00». Los ingresos llevan «+» en las listas. Siempre se llama «monto», no «cantidad» ni «importe».
- **Fecha**: «20 de diciembre» en frases, «22 dic» en filas y en espacios cortos, «Hoy», «Ayer» y «Mañana» en listas. El año, solo si no es el de hoy.
- **Mes**: en minúscula dentro de una frase, «Ya puedes cerrar noviembre»; con mayúscula al empezar.
- **Selector sin elegir**: «Elegir».
- **Título de la pestaña**: «Cuentas · Finanzas».
- **Un camino en la app**: «Tú → Cuentas y categorías».

## Respuestas de un asistente

La app escribe la frase (`summary`) y el asistente la dice primero y tal cual, para que todos respondan con las mismas palabras. Lo que agregue va después, con el mismo tono: sin emojis, sin felicitar ni regañar y sin consejos de dinero que no le pidan. La app lo pide en cada respuesta, junto a la frase.

| Respuesta | Qué va fijo, en este orden | Ejemplo |
| --- | --- | --- |
| Resumen de un mes | Lo gastado y cómo se compara, los ingresos y su promedio, el balance, las tres categorías con más gasto y las habituales que faltan | «En noviembre gastaste $18,400.00, $1,200.00 más que tu promedio. Ingresos: $25,000.00 (promedio: $24,000.00). Balance: $6,600.00. En lo que más gastaste: «Renta» $9,000.00 (promedio: $9,000.00) y «Súper» $4,100.00 (promedio: $3,600.00).» |
| Registrar, corregir o deshacer | Qué pasó, el monto y la fecha, el saldo que queda y, con plantilla, de qué fecha contó. Al deshacer, solo qué pasó y el saldo | «Tacos guardado. $123.45 el 2 de abril. «Débito» queda en $876.55.» |
| Lo que viene | Lo que falta registrar, las plantillas sin monto y las tarjetas por pagar. Después, la lista por fecha | «Enero de 2027: por registrar $8,450.50 de gastos y 1 plantilla sin monto; $300.00 por pagar en «Tarjeta».» |
| Cuadrar una cuenta | Si cuadra o por cuánto no. Después, las pistas como preguntas y qué hacer en la app | «En «Débito» el banco tiene $50.00 más que la app.» |

Después de la frase de un mes van solo lo que hace engañoso al balance, si lo hay, y una gráfica de gastos por categoría, con los montos completos, como en la frase. El asistente no opina sobre cómo le fue a la persona, y dice que el mes «cerró» solo si está cerrado en la app.

El mes en curso no se compara: dice cuánto llevas y cuánto es un mes completo.

En lo que viene, la lista lleva los montos completos, y «sin monto» donde no hay: el asistente no lo estima, salvo que la persona se lo pida.
