# Finance Tracker

El lenguaje de una app de finanzas personales: lo que se registra en el teléfono, de dónde sale el dinero y cómo se cuadra cada mes.

## Language

### Cuentas

**Cuenta**:
Un lugar donde hay dinero o donde se debe: cuenta de banco, efectivo, vales, inversión o tarjeta de crédito.
_Avoid_: cartera, bolsillo; «cuenta» para hablar del acceso a la app (es el usuario)

**Apertura**:
El saldo inicial y la fecha con que una cuenta empieza en la app. Lo que pasó antes se conserva, pero no mueve su saldo.
_Avoid_: alta

**Saldo**:
Lo que hay en una cuenta: su apertura más las entradas menos las salidas desde esa fecha. En una tarjeta de crédito es lo que se debe.
_Avoid_: balance

**Tarjeta de crédito**:
Una cuenta cuyo saldo es deuda. Comprar con ella es un gasto; pagarla es una transferencia.

**Corte**:
La fecha en que la tarjeta cierra un periodo. Dice en qué estado de cuenta entró una compra, no qué día se gastó.
_Avoid_: fecha de pago, cierre

**Fecha límite** (de la tarjeta):
El último día para pagar lo que pide un corte sin generar intereses. Ese día aún cuenta: se paga a más tardar en ella.
_Avoid_: día límite, fecha para pagar, vencimiento

**Pago mínimo**:
Lo menos que el banco acepta por un corte sin cobrar atraso. Pagar solo eso genera intereses: lo que toca pagar es lo que pide el corte, y el mínimo siempre va después.
_Avoid_: mínimo a secas, pago requerido

**Compra en proceso**:
Una compra hecha antes del corte que el banco cobra en el siguiente. Ya es gasto y ya es deuda; solo cambia el corte en que entra.
_Avoid_: compra pendiente

**Límite**:
Lo máximo que el banco presta en una tarjeta desde cierta fecha. Cambia con el tiempo y se conservan los anteriores.
_Avoid_: línea de crédito

**Disponible**:
Lo que queda por usar de una tarjeta: su límite menos lo que se debe.
_Avoid_: saldo, para lo que queda en la tarjeta

**Rendimiento**:
El dinero que una cuenta genera por sí sola. La app lo propone y la persona lo confirma.
_Avoid_: interés, ganancia

### Movimientos

**Movimiento**:
Un hecho que cambia el saldo de una o dos cuentas en un día. Es un gasto, un ingreso, una transferencia o un ajuste.
_Avoid_: transacción, operación

**Gasto**:
Dinero que sale de una cuenta y ya no es de la persona. Cuenta el día que se hace, también con tarjeta.
_Avoid_: egreso, cargo, pago

**Ingreso**:
Dinero que entra a una cuenta desde fuera.
_Avoid_: depósito, abono

**Transferencia**:
Dinero que pasa de una cuenta propia a otra. No es gasto ni ingreso.
_Avoid_: traspaso, pago

**Ajuste**:
La diferencia, a favor o en contra, que hay que sumar al saldo para que coincida con el real. Cambia el saldo y no aparece en los reportes.
_Avoid_: corrección, ajuste de gasto

**Balance** (de un mes):
Sus ingresos menos sus gastos. No cuenta transferencias ni ajustes, así que no dice cuánto hay en las cuentas.
_Avoid_: saldo, que es de una cuenta; «quedó», «sobró»

**Registrar**:
Guardar un movimiento que la persona confirma. Nada se registra solo.
_Avoid_: capturar para el acto completo (capturar es escribir el monto)

**Cuadrar**:
Comparar el saldo de la app con el real y explicar la diferencia, si la hay, con movimientos o con un ajuste.
_Avoid_: conciliar, balancear

**Pendiente**:
Un movimiento registrado que el banco todavía no muestra. Al cuadrar se aparta de la diferencia, y sigue apartado en los meses siguientes hasta que la persona dice que ya aparece.
_Avoid_: en proceso, que es solo de la tarjeta y su corte; por enviar, que es lo que sigue en el teléfono

**Por enviar**:
Un movimiento registrado que sigue en el teléfono porque todavía no se sabe si llegó. No cuenta en ningún saldo. Se envía solo; si el servidor no lo acepta, la persona lo corrige o lo quita.
_Avoid_: pendiente, en cola, sin sincronizar

**Pista**:
Una pregunta que la app hace cuando una cuenta no cuadra y un cambio concreto explica la diferencia completa: un pendiente que ya apareció en el banco, un duplicado, otra cuenta, uno que el banco aún no muestra o un rendimiento. No cambia nada hasta que la persona la acepta.
_Avoid_: sugerencia, error

**Cerrar un mes**:
Dar por cuadradas todas las cuentas de un mes. Desde entonces nada de ese mes ni de los anteriores se puede cambiar; se deshace al reabrirlo.
_Avoid_: corte, conciliar

### Categorías

**Categoría**:
En qué se gastó o de dónde vino un ingreso. Es de gasto o de ingreso y no cambia de tipo; las transferencias y los ajustes no llevan.
_Avoid_: etiqueta, rubro

**Esencial**:
Una categoría de gasto que no se puede dejar de pagar.
_Avoid_: fijo, necesario

**Habitual**:
Una categoría con gasto en al menos 9 de los 12 meses anteriores al que se mira. Si en ese mes no aparece, el gasto cayó en otro mes, falta registrarlo o ya no se hace.
_Avoid_: recurrente, fijo, esencial, que es la que no se puede dejar de pagar

**Archivar**:
Dejar de ofrecer una cuenta o categoría para movimientos nuevos sin tocar su historia. Se deshace al restaurarla.
_Avoid_: borrar, desactivar

### Plantillas

**Plantilla**:
Un gasto, ingreso o transferencia ya descrito, listo para registrarse. Puede no tener monto; entonces se pide al registrar.
_Avoid_: recurrente, favorito, atajo

**Plantilla con fecha**:
Una plantilla que se repite cada cierto número de meses y dice cuándo toca otra vez.
_Avoid_: cargo automático, suscripción

**Fecha que tocaba**:
El día en que correspondía una plantilla con fecha, aunque se registre otro día. Cada una se registra una sola vez.
_Avoid_: fecha del movimiento, vencimiento

**Adelantar**:
Registrar una plantilla antes de la fecha que tocaba y darla por cumplida. Si falta una semana o menos se entiende que es la de esa fecha; si falta más, la persona lo dice. El movimiento cuenta el día que se hace, no el que tocaba.
_Avoid_: prepagar, anticipar; saltar, que no registra nada

**Saltar**:
Pasar una plantilla a su siguiente fecha sin registrar un movimiento.
_Avoid_: omitir, posponer

**Fijar**:
Poner una plantilla antes que las demás que no tocan hoy.
_Avoid_: favorita

### Asistentes

**Asistente**:
Un programa al que la persona deja consultar sus cuentas y, si se lo permite, registrar por ella. Cada uno entra con su propio token, que se ve solo al conectarlo o al cambiarlo.
_Avoid_: bot, agente, integración

**Permiso** (de un asistente):
Lo que puede hacer: «Solo lectura», consultar, o «Lectura y escritura», también registrar, corregir y deshacer lo suyo. Empieza en solo lectura. Quitarle la escritura no lo desconecta: sigue viendo los datos.
_Avoid_: solo consulta, encender o apagar un asistente

**Desconectar** (un asistente):
Dejar de aceptar su token para siempre. Sigue en la lista, aparte, y lo que registró se queda.
_Avoid_: revocar, borrar

**Cambiar token** (de un asistente):
Darle uno nuevo; el anterior deja de servir en ese momento. Conserva su nombre, su permiso y lo que ha hecho.
_Avoid_: rotar, renovar, regenerar

**Caducar** (un token):
Dejar de servir al cumplirse el plazo elegido: 30, 60 o 90 días, 1 año, o nunca. El asistente sigue conectado y vuelve a entrar con un token nuevo.
_Avoid_: expirar, vencer

**Eliminar** (un asistente):
Quitar de la lista uno ya desconectado, sin poder recuperarlo. Lo que registró conserva su nombre y se puede deshacer.
_Avoid_: borrar, archivar

**Deshacer** (un cambio de un asistente):
Revertir algo que un asistente registró o corrigió, si el movimiento sigue como lo dejó. Lo hace la persona, con cualquiera, o el asistente, solo con lo suyo.
_Avoid_: borrar

### Avisos

**Aviso**:
Un mensaje corto que llega a un dispositivo con la app cerrada. Nunca lleva montos ni notas, y no registra nada. «Notificaciones» es solo el nombre de la pantalla donde se eligen.
_Avoid_: notificación, alerta, recordatorio

**Dispositivo**:
El navegador o la app instalada desde donde la persona usa la app. Si activó ahí los avisos, duran lo que su sesión. De una passkey se guarda desde cuál se creó, como «iPhone», aunque después sirva en otros.
_Avoid_: suscripción, teléfono

**Burbuja**:
El número de plantillas con fecha que tocan hoy o están atrasadas, junto a Registrar o en el ícono de la app. Cada una cuenta una vez, aunque deba varias fechas. Sin ninguna, no se ve.
_Avoid_: badge, globo, contador, notificación

### Persona

**Foto de perfil**:
La imagen con que la persona se reconoce en la app. Es una sola, cuadrada, y va donde irían sus iniciales. Solo la ve ella: los asistentes no.
_Avoid_: avatar, imagen de perfil

**Passkey**:
Una llave que guarda el dispositivo o el administrador de contraseñas de la persona, y con la que entra a la app tras comprobar que es ella: con Face ID, su huella o el código del dispositivo. Solo sirve en el ambiente donde se creó. Se le llama por dónde está guardada, como «1Password». Desde que hay una, la contraseña sola ya no abre la app. Eliminarla en la app no la borra de ahí, y la última no se puede eliminar.
_Avoid_: llave de acceso, clave de acceso, credencial

**Sesión**:
El acceso abierto de la persona en un dispositivo, desde que entra hasta que la cierra o vence. Un dispositivo puede haber tenido varias. Los asistentes no tienen: entran con su token.
_Avoid_: dispositivo, acceso, conexión

### La app

**Versión**:
El número con que se publica la app en producción, como `v1.0.0`. Es un tag de git en un commit.
_Avoid_: release, build

### Historia

**Bitácora**:
El registro de cada cambio a los datos de la persona: quién lo hizo (ella, un asistente o la importación), qué cambió, y cómo era antes y después. Solo se le añade: nada de ahí se corrige ni se borra. No es la lista de lo que hizo un asistente, que solo tiene sus cambios y sirve para deshacerlos.
_Avoid_: historial, auditoría, log

**Importado**:
Lo que vino de Notion, a diferencia de lo registrado en la app.
_Avoid_: migrado, sincronizado
