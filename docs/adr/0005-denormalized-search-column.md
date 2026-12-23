# La búsqueda lee una columna de texto ya armada

`movements.search` guarda, sin acentos ni mayúsculas, el nombre y la nota junto con el tipo, la categoría y las cuentas. SQLite no sabe quitar acentos y D1 limita los patrones `LIKE` a 50 bytes, así que se busca con `instr` sobre ese texto. El costo es mantenerlo al día.

## Consecuencias

- Solo `movement-search.ts` arma ese texto. Renombrar una cuenta o categoría lo actualiza en el mismo `batch`.
- Cada palabra lleva un espacio delante y la puntuación separa: `q` coincide solo al inicio de una palabra, y buscar «ia» no encuentra «farmacia».
