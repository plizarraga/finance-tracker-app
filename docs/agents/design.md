# Diseño de pantallas

El diseño vive en dos artifacts privados de claude.ai:

- **[Design System](https://claude.ai/artifact/JcqfDBcQc4vP9YSn2ZYXsT)**: colores, letra, medidas y los componentes de la app, con su código real y una nota de uso cada uno.
- **[Lienzo](https://claude.ai/artifact/4oNwpHPNcHjyvnaGSPvuzE)** («Finanzas · Pantallas»): el mapa, una página por área, tres recorridos y la página «Propuestas». Cada marco trae claro y oscuro.

El código manda en lo que ya existe; el lienzo, en lo nuevo hasta que se programa.

## Qué se aprueba antes de programar

| El cambio | Camino |
| --- | --- |
| Pantalla nueva, o elementos que se agregan, se quitan o se reacomodan | Propuesta en el lienzo; se programa cuando la persona la aprueba en el chat |
| Textos, colores ya definidos y errores | Directo al código |

## Proponer una pantalla

1. Lee en el Design System la nota de cada componente que vayas a usar. Solo se dibuja uno nuevo si ninguno sirve, y se dice en la propuesta.
2. En «Propuestas», duplica los cuatro marcos `project/propuesta-*.dc.html`: teléfono y computadora, en claro y en oscuro. Los datos son inventados y los textos siguen `docs/copy.md`.
3. Enlaza la página (`<lienzo>#page-propuestas`) y espera el sí. Un agente sin acceso a los artifacts se detiene aquí y lo reporta.

## Después de integrar un PR que cambia pantallas o componentes compartidos

Lo hace la sesión principal, que tiene los artifacts. Es parte de la misma tarea, no un pendiente que se ofrece. Termina cuando cada pantalla que cambió tiene su captura nueva, su propuesta ya no está y cada componente compartido que cambió está al día en los dos artifacts.

1. **Captura.** `pnpm design:captures` las toma todas. Para unas cuantas: `pnpm build` y `pnpm --filter e2e captures -g "<nombre>"`. Los nombres son los de `e2e/support/screens.ts` y `e2e/captures/extra-screens.ts`: una pantalla nueva se agrega ahí. Salen en `e2e/.captures/`, una por tema. Las que guardan datos dependen del orden: si una sale rara a solas, toma todas. Las pantallas y los recorridos van en corridas aparte, cada una con su base nueva: un recorrido cierra el mes.
2. **Une los temas**, claro a la izquierda: `magick <slug>-light.png <slug>-dark.png +append <slug>.png`.
3. **Lienzo.** Sube la imagen con `upload_asset` y cambia su `/_blob/<id>` en `project/t-<slug>.dc.html` (teléfono), `c-<slug>.dc.html` (computadora) o `flujo-<gasto|tarjeta|cierre>-<n>.dc.html`. Las miniaturas del mapa, en `project/Main.dc.html`, usan los mismos ids. Si cambió el alto de la captura, cambia también el del marco en `project/canvas.json`.
4. **Design System**, si cambió un componente compartido o `globals.css`: `pnpm design:bundle` arma `bundle.js` y `bundle.css` en `scripts/design-system/.out/`. Van en `project/components/` del Design System y en `project/ds/finance-tracker/components/` del lienzo, que lleva su propia copia. Un componente nuevo se agrega en `scripts/design-system/entry.tsx` en el mismo PR que lo crea (`pnpm test:scripts` falla si falta) y, al integrar, lleva sus tipos en `index.d.ts`, su nota y su muestra, como los demás. Un color o una medida se cambian en `tokens.json`.

Pide la versión viva (`get_artifact`) justo antes de cada actualización: abrir el lienzo en el navegador puede guardar una. Sube solo los archivos que cambian, en modo `patch`.
