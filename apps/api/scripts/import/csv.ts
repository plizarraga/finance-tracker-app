export type Csv = { header: string[]; rows: string[][]; problems: string[] };

/**
 * Lee un CSV completo. Unas comillas mal puestas moverían las columnas en silencio: van en `problems`, y
 * la lectura sigue para encontrar todas.
 */
export function parseCsv(text: string): Csv {
  const source = text.replace(/^\uFEFF/, "").replaceAll("\r\n", "\n");
  const records: string[][] = [[]];
  const problems: string[] = [];
  let at = 0;
  const fail = (problem: string) => void problems.push(`fila ${records.length}: ${problem}`);
  while (at < source.length) {
    let value = "";
    if (source[at] === '"') {
      const start = at + 1;
      do {
        at = source.indexOf('"', at + 1);
        // Dos seguidas son una comilla del texto: el campo sigue.
      } while (at !== -1 && source[at + 1] === '"' && ++at);
      if (at === -1) {
        fail("tiene una comilla sin cerrar");
        break;
      }
      value = source.slice(start, at++).replaceAll('""', '"');
    }
    // Lo que va sin comillas; después de un campo que sí las lleva no debe quedar nada.
    const start = at;
    while (at < source.length && source[at] !== "," && source[at] !== "\n") at++;
    const plain = source.slice(start, at);
    if (plain.includes('"') || (plain && source[start - 1] === '"')) {
      fail(`tiene una comilla fuera de lugar en «${plain}»`);
    }
    records.at(-1)?.push(value + plain);
    if (at >= source.length) break;
    if (source[at] === "\n") {
      if (at + 1 < source.length) records.push([]);
    } else if (at + 1 === source.length) records.at(-1)?.push("");
    at++;
  }
  const [header = [], ...rows] = records;
  return { header, rows, problems };
}
