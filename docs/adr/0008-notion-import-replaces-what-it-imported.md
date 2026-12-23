# La importación de Notion reemplaza todo lo importado

Cada importación deja lo que tiene `source = 'import'` exactamente como la exportación, en vez de calcular diferencias. Es seguro repetirla porque los ids salen del contenido original de cada fila (los nombres de Notion, sin URL): cambiar el mapa de categorías no los cambia y nada se duplica.

## Consecuencias

- Lo registrado en la app no se toca. Si algo importado se editó en la app, la importación se detiene sin escribir.
- No puede notar un movimiento importado que se borró en la app: al repetirla, vuelve.
- Las cuentas, categorías y plantillas importadas llevan un UUID v8, que la app nunca genera: así se distinguen sin una columna más. Generar v8 en la app rompería esa distinción.
