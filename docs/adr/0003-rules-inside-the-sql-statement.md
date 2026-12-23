# Las reglas que dependen de otras filas van dentro de la sentencia

D1 no tiene transacciones interactivas: entre leer una cuenta y escribir el movimiento, la cuenta pudo archivarse. Por eso la condición va dentro del `INSERT ... SELECT` o del `UPDATE`, y lo que debe pasar junto va en un solo `batch`. Comprobar antes en el servicio se lee más fácil, pero deja esa ventana abierta.

## Consecuencias

- Si la sentencia no escribió, el servicio averigua por qué y lanza el `ApiError`. La condición en SQL y esa explicación deben decir lo mismo (`movement-references.ts`).
- Si entre las dos cosas el motivo desapareció, responde `changed_meanwhile`.
