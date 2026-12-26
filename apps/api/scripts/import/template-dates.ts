import { addDays, EARLY_DAYS, longDate, nextDueDate, normalizeText, type Template } from "contract";
import type { ImportData, ImportMovement } from "./write.ts";

/** Los movimientos que se toman por usos de una plantilla: Notion no los liga, así que se busca su nombre. */
export const usesOf = (
  { type, name }: Pick<Template, "type" | "name">,
  movements: readonly ImportMovement[],
) => movements.filter((m) => m.type === type && normalizeText(m.name) === normalizeText(name));

/**
 * Las plantillas cuya próxima fecha se salta una que nadie registró: esa ya no saldría en «Te toca». No depende del
 * día de hoy: la fecha saltada puede no haber llegado y tampoco saldría.
 */
export function reviewTemplateDates({ templates, movements }: ImportData): string[] {
  const unmatched: string[] = [];
  const skipped = templates.flatMap((template) => {
    const { name, nextDate, repeatMonths, anchorDay } = template;
    if (nextDate === null || repeatMonths === null || anchorDay === null) return [];
    const last = usesOf(template, movements)
      .map(({ date }) => date)
      .toSorted()
      .at(-1);
    if (last === undefined) {
      unmatched.push(name);
      return [];
    }
    const previous = nextDueDate(nextDate, -repeatMonths, anchorDay);
    // El mismo margen con que la app da por cumplida una fecha que aún no llega.
    if (last >= addDays(previous, -EARLY_DAYS)) return [];
    return [
      `Plantilla «${name}»: su próxima fecha es el ${longDate(nextDate)}, pero no aparece registrada la del ${longDate(previous)}; el último movimiento con su nombre es del ${longDate(last)}.`,
    ];
  });
  if (unmatched.length === 0) return skipped;
  const names = unmatched.map((name) => `«${name}»`).join(", ");
  return [
    ...skipped,
    `Plantillas con fecha y sin un movimiento con su nombre; revisa a mano que su próxima fecha no se salte ninguna: ${names}.`,
  ];
}
