# Usar un asistente

Un asistente consulta tus cuentas y, si se lo permites, registra por ti. Aquí está cómo conectarlo, qué pedirle y qué hacer si falla. Por qué funciona así: [ADR 0012](adr/0012-assistants-use-their-own-token.md).

## Antes de conectar

- **Lo que consulta sale de la app.** Quien hace el asistente recibe tus nombres de cuentas, montos y notas. Revisa cómo usa tus datos.
- **Un token por asistente.** Así desconectas uno sin afectar a los demás y sabes cuál registró cada cosa.
- **El token es una contraseña.** Va en la configuración del conector, nunca en un chat ni en una captura.

## Conectar

En la app: Tú → Asistentes → Conectar un asistente (o «Conectar otro»).

1. Ponle nombre, elige cuánto dura el token (30, 60 o 90 días, 1 año, o nunca caduca) y toca «Conectar».
2. Copia la dirección y el token en el asistente, como se explica abajo. El token solo se ve esta vez.

### Claude, en la app o en la web

Agrégalo desde la web, no desde la app de escritorio: ahí puede no dejarte elegir la autenticación. Una vez agregado funciona en las dos.

1. Abre [claude.ai/customize/connectors](https://claude.ai/customize/connectors).
2. Toca «+ Add» y «Add custom connector», pega la dirección `https://<dominio>/mcp` y toca «Continue».
3. En «Sign-in method» elige «API key», no OAuth, y pega solo el token.
4. En «Send as» elige «Authorization: Bearer» y toca «Add».

### Muse, de Meta

No tiene una pantalla para agregar conectores: se lo pides en el chat y te guía.

1. Escríbele que quieres conectar un servidor MCP.
2. Cuando pida la dirección, dale `https://<dominio>/mcp`.
3. Cuando pida el método de autenticación, responde «Bearer token».
4. Pega el token, sin la palabra `Bearer`, en la pantalla segura que abre para la credencial; nunca en el chat. Muse agrega `Bearer` y verifica la conexión.

### ChatGPT y Dot

Agrégalo desde la web, en un espacio de trabajo Business: así queda en tu cuenta y Dot también lo ve. Si lo agregas en los MCP de la app de escritorio, se guarda solo en esa computadora y Dot no lo encuentra.

1. Abre [chatgpt.com/plugins](https://chatgpt.com/plugins) en el navegador.
2. Toca «+» y «Add custom MCP server», y pega la dirección `https://<dominio>/mcp`.
3. En la autenticación elige «API key», de tipo «Bearer».
4. Pega solo el token, sin la palabra `Bearer`, en la ventana que se abre.

### Comprobar que funciona

Pregúntale «¿Cuánto gasté el mes pasado?» y compáralo con la app.

## Qué pedirle

| Para | Ejemplo |
| --- | --- |
| Ver saldos | «¿Cuánto tengo en cada cuenta?» |
| Resumir un mes | «¿En qué gasté más en noviembre?» |
| Ver un mes con gráfica | «Hazme un resumen de noviembre con una gráfica y dime si algo hace engañoso el balance» |
| Buscar | «Busca mis gastos de gasolina de octubre» |
| Sumar | «¿Cuánto llevo en restaurantes este año?» |
| Ver lo que toca | «¿Qué pagos vienen esta semana?» |
| Ver lo que viene en un mes | «¿Qué pagos vienen en enero?» |
| Cuadrar una cuenta | «Mi banco dice 1,234.50 en Nómina, ¿cuadra?» |

Al cuadrar da la diferencia y pistas, pero no corrige nada. En una tarjeta de crédito, dile el crédito disponible, no lo que debes.

## Dejar que registre

Empieza en «Solo lectura». Para que registre, enciende su interruptor en la lista de Asistentes y queda en «Lectura y escritura»; se apaga ahí mismo.

Apagar el interruptor no lo desconecta: sigue viendo tus datos. Para que deje de verlos, usa «Desconectar».

| Para | Ejemplo |
| --- | --- |
| Registrar | «Registra 250 de súper con Efectivo» |
| Pagar la tarjeta | «Pagué 3,000 de la tarjeta desde Nómina» |
| Usar una plantilla | «Registra la renta con su plantilla» |
| Adelantar una plantilla más de una semana | «Ya pagué la renta del mes que entra, regístrala con su plantilla» |
| Corregir | «El súper de hoy fue de 270, corrígelo» |
| Deshacer | «Deshaz lo último que registraste» |

No puede crear ni corregir ajustes, cerrar o reabrir un mes, cambiar cuentas, categorías, plantillas o cortes, ni borrar lo que no registró. Eso se hace en la app.

Lo que registró o corrigió está en «Lo que han hecho», y ahí mismo lo puedes deshacer si el movimiento no ha cambiado después.

## Cambiar el token o desconectar

Toca el nombre del asistente en la lista.

- **Cambiar token:** si caducó, se perdió o alguien pudo verlo. El anterior deja de servir en ese momento; pega el nuevo en el asistente. En Claude no se puede editar: quita el conector y [agrégalo otra vez](#claude-en-la-app-o-en-la-web) con el token nuevo.
- **Desconectar:** deja de entrar para siempre. Lo que registró se queda. Quita también el conector en el asistente.

## Si algo falla

| Qué pasa | Qué hacer |
| --- | --- |
| Error 401 o «no autorizado» | El token está mal copiado, caducó, se cambió o el asistente está desconectado. Revisa su pantalla; si sigue conectado, usa «Cambiar token» |
| «Couldn't register with the sign-in service» | El conector de Claude quedó con OAuth. Quítalo y agrégalo desde la web con «API key» |
| No ofrece registrar | Está en «Solo lectura»: enciende su interruptor. Si sigue igual, abre un chat nuevo o reconecta el conector |
| Dot dice que no ve el servidor | Se agregó en la app de escritorio. [Agrégalo desde la web](#chatgpt-y-dot) |
| Claude no deja elegir «API key» | Agrega el conector desde la web, no desde la app de escritorio |
| Claude no deja cambiar el token | Quita el conector y agrégalo otra vez con el token nuevo |
| Lo apagué y sigue viendo mis datos | El interruptor solo quita la escritura. Usa «Desconectar» |
| No deja deshacer | El movimiento cambió después. Corrígelo en la app |
| Dice que van demasiadas llamadas (`too_many_calls`) | Hizo más de 60 en un minuto, casi siempre porque se quedó repitiendo algo. Espera un minuto y pídele que siga; lo que frenó no se guardó, así que no queda duplicado. Si pasa seguido sin que le pidas mucho, cambia el token: alguien más pudo estar usándolo |
| Una cifra no coincide con la app | Pregúntale qué fechas, cuentas y categorías usó. Las transferencias y los ajustes no cuentan como gasto |
