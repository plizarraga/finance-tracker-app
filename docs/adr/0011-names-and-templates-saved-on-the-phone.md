# En el teléfono se guardan nombres y plantillas, nunca saldos ni movimientos

Registrar es lo primero que se ve y se abre muchas veces al día: esperar a la red cada vez la haría lenta. La app guarda en `localStorage` los nombres de cuentas, las categorías y las plantillas, se pinta con eso y lo confirma en segundo plano. Lo que el ADR 0007 deja fuera sigue fuera: ningún saldo, movimiento ni correo queda ahí.

La excepción es un alta de la que no llegó respuesta. Se guarda completa hasta saber qué pasó, porque el `id` del ADR 0002 solo evita duplicados si repetirla usa el mismo, aunque la app se haya cerrado en medio.

## Consecuencias

- Lo guardado cuenta como viejo: se enseña y se vuelve a pedir. Si cambia su forma, se sube `VERSION` en `saved-data.ts` y lo anterior se ignora.
- Al cerrar la sesión o al vencer se borra todo, también lo que estaba en memoria: puede entrar otra persona. Solo queda lo que eligió sobre los avisos la última persona que los encendió o apagó en ese dispositivo, con una huella de su correo: un seudónimo, no un dato anónimo (ADR 0013).
- Dos altas idénticas el mismo día, la primera sin respuesta, se toman como la misma. Es preferible a registrar dos veces lo mismo.
