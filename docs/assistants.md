# Usar un asistente

Un asistente consulta tus cuentas y, si se lo permites, registra por ti. Aquí está cómo conectarlo, qué pedirle y qué hacer si falla. Por qué funciona así: [ADR 0012](adr/0012-assistants-use-their-own-token.md).

## Antes de conectar

- **Lo que consulta sale de la app.** Quien hace el asistente recibe tus nombres de cuentas, montos y notas. Revisa cómo usa tus datos.
- **Un token por asistente.** Así desconectas uno sin afectar a los demás y sabes cuál registró cada cosa.
- **El token es una contraseña.** Va en la configuración del conector, nunca en un chat ni en una captura.

## Conectar

En la app: Cuentas → Preferencias → Asistentes → Conectar un asistente (o «Conectar otro»).

1. Ponle nombre, elige cuánto dura el token (90 días, 1 año o nunca caduca) y toca «Conectar».
2. Copia la dirección y el token en el asistente, como se explica abajo. El token solo se ve esta vez.

### Claude, en la app o en la web

1. Abre Configuración, Conectores y agrega un conector personalizado.
2. Pega la dirección: `https://<dominio>/mcp`.
3. En «Request headers» agrega `Authorization` y pega lo que copia el botón «Copiar valor». Si te pide una «API key», pega solo el token y elige «Authorization: Bearer».

### Claude Code

```bash
claude mcp add --transport http finanzas https://<dominio>/mcp --header "Authorization: Bearer <token>"
```

### n8n u otro cliente MCP

La misma dirección y la misma cabecera: `Authorization: Bearer <token>`. El transporte es HTTP («streamable HTTP»). Un cliente que solo acepte OAuth no puede entrar.

### Comprobar que funciona

Pregúntale «¿Cuánto gasté el mes pasado?» y compáralo con la app.

## Qué pedirle

| Para | Ejemplo |
| --- | --- |
| Ver saldos | «¿Cuánto tengo en cada cuenta?» |
| Resumir un mes | «¿En qué gasté más en noviembre?» |
| Buscar | «Busca mis gastos de gasolina de octubre» |
| Sumar | «¿Cuánto llevo en restaurantes este año?» |
| Ver lo que toca | «¿Qué pagos vienen esta semana?» |
| Cuadrar una cuenta | «Mi banco dice 1,234.50 en Nómina, ¿cuadra?» |

Al cuadrar da la diferencia y pistas, pero no corrige nada. En una tarjeta de crédito, dile el crédito disponible, no lo que debes.

## Dejar que registre

Empieza solo consultando. Para que registre, enciende su interruptor en la lista de Asistentes; se apaga ahí mismo.

| Para | Ejemplo |
| --- | --- |
| Registrar | «Registra 250 de súper con Efectivo» |
| Pagar la tarjeta | «Pagué 3,000 de la tarjeta desde Nómina» |
| Usar una plantilla | «Registra la renta con su plantilla» |
| Corregir | «El súper de hoy fue de 270, corrígelo» |
| Deshacer | «Deshaz lo último que registraste» |

No puede crear ni corregir ajustes, cerrar o reabrir un mes, cambiar cuentas, categorías, plantillas o cortes, ni borrar lo que no registró. Eso se hace en la app.

Lo que registró o corrigió está en «Lo que han hecho», y ahí mismo lo puedes deshacer si el movimiento no ha cambiado después.

## Cambiar el token o desconectar

Toca el nombre del asistente en la lista.

- **Cambiar token:** si caducó, se perdió o alguien pudo verlo. El anterior deja de servir en ese momento; pega el nuevo en el asistente.
- **Desconectar:** deja de entrar para siempre. Lo que registró se queda. Quita también el conector en el asistente.

## Si algo falla

| Qué pasa | Qué hacer |
| --- | --- |
| Error 401 o «no autorizado» | El token está mal copiado, caducó, se cambió o el asistente está desconectado. Revisa su pantalla; si sigue conectado, usa «Cambiar token» |
| No ofrece registrar | Enciende su interruptor. Si sigue igual, abre un chat nuevo o reconecta el conector |
| Claude no deja cambiar la cabecera | Quita el conector y agrégalo otra vez con el token nuevo |
| No deja deshacer | El movimiento cambió después. Corrígelo en la app |
| Una cifra no coincide con la app | Pregúntale qué fechas, cuentas y categorías usó. Las transferencias y los ajustes no cuentan como gasto |
