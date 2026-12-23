import { createHash } from "node:crypto";
import {
  type ACCOUNT_KINDS,
  addDays,
  type CATEGORY_KINDS,
  type MovementType,
  nextDueDate,
  type TemplateType,
} from "contract";

/*
 * Datos inventados y repetibles: el mismo mes siempre sale igual y con los mismos `id`. Por eso volver a
 * sembrar no duplica, y hacerlo otro día solo agrega lo que faltaba.
 */

/** Un UUID que siempre es el mismo para la misma clave. */
function demoId(key: string): string {
  const hex = createHash("sha256").update(`demo:${key}`).digest("hex");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `4${hex.slice(13, 16)}`,
    `8${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join("-");
}

/** Números al azar entre 0 y 1 que siempre salen en el mismo orden para la misma clave (mulberry32). */
function randomFrom(key: string): () => number {
  let state = createHash("sha256").update(key).digest().readUInt32LE(0);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

const FIRST_YEAR = 2024;
export const OPENING_DATE = `${FIRST_YEAR}-01-01`;

type DemoAccount = {
  id: string;
  name: string;
  kind: (typeof ACCOUNT_KINDS)[number];
  openingCents: number;
  earnsYield: boolean;
  statementDay: number | null;
  archived: boolean;
};

const account = (
  name: string,
  kind: DemoAccount["kind"],
  openingCents: number,
  change: Partial<DemoAccount> = {},
): DemoAccount => ({
  id: demoId(`account:${name}`),
  name,
  kind,
  openingCents,
  earnsYield: false,
  statementDay: null,
  archived: false,
  ...change,
});

const payroll = account("Nómina", "checking", 42_000_00);
const cash = account("Efectivo", "cash", 1_500_00);
const vouchers = account("Vales de despensa", "voucher", 800_00);
const investment = account("Inversión a plazo", "investment", 1_250_000_00, { earnsYield: true });
const card = account("Tarjeta Azul", "credit", -4_200_00, { statementDay: 12 });
const closed = account("Ahorro anterior", "checking", 18_750_00, { archived: true });

export const DEMO_ACCOUNTS = [card, payroll, cash, vouchers, investment, closed];

/** La tarjeta ha tenido dos límites. */
export const DEMO_LIMITS = [
  { accountId: card.id, fromDate: OPENING_DATE, cents: 40_000_00 },
  { accountId: card.id, fromDate: "2026-03-01", cents: 50_000_00 },
];

/** Desde este mes hay siempre compras justo antes y después del corte de la tarjeta. */
const FIRST_MONTH_AROUND_CUT = "2026-11";

type DemoCategory = {
  id: string;
  name: string;
  kind: (typeof CATEGORY_KINDS)[number];
  essential: boolean;
  archived: boolean;
};

const category = (
  name: string,
  change: Partial<Pick<DemoCategory, "kind" | "essential" | "archived">> = {},
): DemoCategory => {
  const { kind = "expense", essential = false, archived = false } = change;
  return { id: demoId(`category:${kind}:${name}`), name, kind, essential, archived };
};

const groceries = category("Súper", { essential: true });
const home = category("Casa", { essential: true });
const services = category("Servicios", { essential: true });
const transport = category("Transporte", { essential: true });
const health = category("Salud", { essential: true });
const restaurants = category("Restaurantes");
const coffee = category("Café");
const clothes = category("Ropa");
const fun = category("Entretenimiento");
const gifts = category("Regalos y celebraciones familiares");
const gym = category("Gimnasio", { archived: true });
const salary = category("Sueldo", { kind: "income" });
const yields = category("Rendimientos", { kind: "income" });
const refunds = category("Reembolsos", { kind: "income" });

export const DEMO_CATEGORIES = [
  groceries,
  home,
  services,
  transport,
  health,
  restaurants,
  coffee,
  clothes,
  fun,
  gifts,
  gym,
  salary,
  yields,
  refunds,
];

export type DemoMovement = {
  id: string;
  type: MovementType;
  date: string;
  cents: number;
  accountId: string;
  toAccountId: string | null;
  categoryId: string | null;
  name: string;
  note: string;
};

/** `[nombre, categoría, mínimo, máximo]`, en pesos. */
const EXTRAS: [string, DemoCategory, number, number][] = [
  ["Farmacia", health, 90, 850],
  ["Consulta dental", health, 700, 1_600],
  ["Zapatos", clothes, 900, 2_400],
  ["Cine", fun, 160, 480],
  ["Regalo de cumpleaños para la abuela y pastel para toda la familia", gifts, 600, 2_100],
  ["Plomero", home, 450, 1_800],
  ["Veterinaria", health, 350, 1_900],
];

/** Todo lo de un mes, incluidos los días que todavía no llegan. */
function movementsOfMonth(month: string): DemoMovement[] {
  const random = randomFrom(month);
  const between = (min: number, max: number) => Math.round((min + random() * (max - min)) * 100);
  const anyDay = () => 1 + Math.floor(random() * 28);
  const monthNumber = Number(month.slice(5));
  const movements: DemoMovement[] = [];

  const add = (
    type: MovementType,
    day: number,
    cents: number,
    from: DemoAccount,
    rest: { to?: DemoAccount; category?: DemoCategory; name?: string; note?: string } = {},
  ) =>
    movements.push({
      id: demoId(`movement:${month}:${movements.length}`),
      type,
      date: `${month}-${String(day).padStart(2, "0")}`,
      cents,
      accountId: from.id,
      toAccountId: rest.to?.id ?? null,
      categoryId: rest.category?.id ?? null,
      name: rest.name ?? "",
      note: rest.note ?? "",
    });
  const spend = (
    day: number,
    cents: number,
    from: DemoAccount,
    inCategory: DemoCategory,
    name = "",
  ) => add("expense", day, cents, from, { category: inCategory, name });

  add("income", 1, 24_350_00, payroll, { category: salary, name: "Quincena" });
  add("income", 15, 24_350_00, payroll, { category: salary, name: "Quincena" });
  add("transfer", 1, 2_800_00, payroll, { to: vouchers, name: "Vales del mes" });
  add("transfer", 2, 3_000_00, payroll, { to: cash, name: "Retiro del cajero" });
  spend(3, 12_500_00, payroll, home, "Renta");
  spend(8, 649_00, card, services, "Internet y teléfono");
  spend(anyDay(), between(700, 1_250), vouchers, groceries, "Súper de la semana");
  spend(anyDay(), between(700, 1_250), vouchers, groceries, "Súper de la semana");
  spend(anyDay(), between(350, 1_400), card, groceries, "Mercado");
  spend(anyDay(), between(55, 240), card, transport, "Taxi");
  spend(anyDay(), between(55, 240), card, transport, "Taxi al aeropuerto");
  spend(anyDay(), between(180, 900), card, restaurants, "Comida con el equipo");
  spend(anyDay(), between(120, 600), cash, restaurants, "Tacos");
  spend(anyDay(), between(45, 130), cash, coffee);
  const [name, extra, min, max] = EXTRAS[Math.floor(random() * EXTRAS.length)] ?? EXTRAS[0]!;
  spend(anyDay(), between(min, max), card, extra, name);

  if (monthNumber % 2 === 0) spend(11, between(380, 920), payroll, services, "Luz");
  if (month < "2025-04") spend(5, 599_00, card, gym, "Mensualidad");
  if (monthNumber % 3 === 0) {
    add("income", 28, between(7_800, 9_400), investment, { category: yields });
    add("adjustment", 27, between(-60, 60) || 100, cash, { note: "Conteo del efectivo" });
  }
  if (monthNumber % 4 === 0) {
    add("income", 19, between(150, 900), payroll, {
      category: refunds,
      name: "Devolución de una compra",
    });
  }
  if (monthNumber === 12) {
    add("income", 18, 36_500_00, payroll, { category: salary, name: "Aguinaldo" });
    spend(20, between(2_500, 4_800), card, gifts, "Regalos de Navidad");
  }
  if (month === "2024-02") {
    add("transfer", 9, closed.openingCents, closed, { to: payroll, name: "Cierre de la cuenta" });
  }
  if (month === "2025-06") {
    const down = "Enganche del departamento en preventa, primera de tres aportaciones pactadas";
    spend(17, 385_000_00, investment, home, down);
  }
  // Al final, para que lo ya sembrado conserve sus `id`.
  if (month >= FIRST_MONTH_AROUND_CUT) {
    spend(11, 90_50, card, restaurants, "Comida corrida");
    spend(12, 180_00, card, transport, "Taxi de regreso");
    spend(13, 320_00, card, gifts, "Libro para regalar");
    // Uno registrado dos veces: respondiendo $57 más de efectivo, el cierre pregunta si es un duplicado.
    spend(14, 57_00, cash, coffee, "Café de la esquina");
    spend(14, 57_00, cash, coffee, "Café de la esquina");
  }
  return movements;
}

/** Los meses `YYYY-MM` desde el primero hasta el de `today`. */
function monthsUntil(today: string): string[] {
  const months: string[] = [];
  for (let i = 0; ; i++) {
    const month = `${FIRST_YEAR + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
    if (month > today.slice(0, 7)) return months;
    months.push(month);
  }
}

/** Los movimientos desde 2024 hasta `today`. Cada mes se paga la tarjeta con lo que se compró el anterior. */
export function demoMovements(today: string): DemoMovement[] {
  let owed = -card.openingCents;
  return monthsUntil(today)
    .flatMap((month) => {
      const movements = movementsOfMonth(month);
      const payment: DemoMovement = {
        id: demoId(`payment:${month}`),
        type: "transfer",
        date: `${month}-20`,
        cents: owed,
        accountId: payroll.id,
        toAccountId: card.id,
        categoryId: null,
        name: "Pago de la tarjeta",
        note: "",
      };
      owed = movements
        .filter((movement) => movement.accountId === card.id)
        .reduce((sum, movement) => sum + movement.cents, 0);
      return [...movements, payment];
    })
    .filter((movement) => movement.date <= today);
}

/** Un asistente conectado, con permiso de registrar. */
export const DEMO_ASSISTANT = {
  id: demoId("assistant:Claude"),
  name: "Claude",
  timeZone: "America/Mexico_City",
};

/** Lo que hizo con unos movimientos de cada mes: los registró, o los corrigió y antes costaban esto. */
const ASSISTANT_WORK: Record<string, { action: "create" } | { action: "edit"; from: number }> = {
  "Comida corrida": { action: "create" },
  "Taxi de regreso": { action: "edit", from: 150_00 },
  "Libro para regalar": { action: "create" },
};

export type DemoChange = {
  id: string;
  movementId: string;
  action: "create" | "edit";
  /** Lo que costaba antes de corregirlo. */
  from: number | null;
  createdAt: number;
};

/** Lo que hizo el asistente, el mismo día de cada movimiento. */
export function demoChanges(today: string): DemoChange[] {
  return demoMovements(today).flatMap(({ id, name, date }) => {
    const work = ASSISTANT_WORK[name];
    if (!work) return [];
    const createdAt = Math.min(Date.parse(`${date}T20:15:00Z`), Date.now());
    const from = work.action === "edit" ? work.from : null;
    return [{ id: demoId(`change:${id}`), movementId: id, action: work.action, from, createdAt }];
  });
}

export type DemoTemplate = {
  id: string;
  type: TemplateType;
  name: string;
  cents: number | null;
  accountId: string;
  toAccountId: string | null;
  categoryId: string | null;
  note: string;
  pinned: boolean;
  lastUsedAt: number | null;
  repeatMonths: number | null;
  nextDate: string | null;
};

/** Plantillas de todas las formas: una toca `today`, una está atrasada y una usa la cuenta archivada. */
export function demoTemplates(today: string): DemoTemplate[] {
  const templates: DemoTemplate[] = [];
  /** `[centavos, cuenta, categoría o cuenta de destino]`; sin monto se pregunta cada vez. */
  const add = (
    type: TemplateType,
    name: string,
    [cents, from, to]: [number | null, DemoAccount, DemoCategory | DemoAccount],
    rest: Partial<Pick<DemoTemplate, "note" | "pinned" | "repeatMonths" | "nextDate">> = {},
  ) =>
    templates.push({
      id: demoId(`template:${name}`),
      type,
      name,
      cents,
      accountId: from.id,
      toAccountId: type === "transfer" ? to.id : null,
      categoryId: type === "transfer" ? null : to.id,
      note: "",
      pinned: false,
      // Las primeras son las usadas más recientemente.
      lastUsedAt: Date.parse(`${today}T12:00:00Z`) - templates.length * 86_400_000,
      repeatMonths: null,
      nextDate: null,
      ...rest,
    });
  /** El próximo día `day` después de `today`. */
  const upcoming = (day: number) => {
    const thisMonth = `${today.slice(0, 7)}-${String(day).padStart(2, "0")}`;
    return thisMonth > today ? thisMonth : nextDueDate(thisMonth, 1, day);
  };

  add("expense", "Celular", [300_00, card, services], { repeatMonths: 1, nextDate: today });
  add("expense", "Mantenimiento del edificio", [1_850_00, payroll, home], {
    repeatMonths: 1,
    nextDate: addDays(today, -2),
  });
  add("expense", "Despensa", [null, vouchers, groceries], { pinned: true });
  add("expense", "Café", [57_00, cash, coffee]);
  add("expense", "Gasolina", [null, card, transport]);
  add("income", "Clase particular", [1_400_00, payroll, refunds]);
  add("expense", "Tacos", [null, cash, restaurants]);
  add("transfer", "Retiro del cajero", [1_000_00, payroll, cash]);
  add("expense", "Higiene", [null, card, health]);
  add("expense", "Renta", [12_500_00, payroll, home], { repeatMonths: 1, nextDate: upcoming(3) });
  add("expense", "Internet", [649_00, card, services], { repeatMonths: 1, nextDate: upcoming(8) });
  add("income", "Rendimiento del plazo", [null, investment, yields], {
    repeatMonths: 6,
    nextDate: nextDueDate(upcoming(28), 2, 28),
  });
  add("expense", "Seguro del departamento", [4_320_50, card, home], {
    repeatMonths: 12,
    nextDate: nextDueDate(upcoming(14), 3, 14),
    note: "Póliza anual",
  });
  add("transfer", "Pago de la tarjeta", [null, payroll, card]);
  add("expense", "Regalo del intercambio de fin de año con toda la familia", [500_00, cash, gifts]);
  add("transfer", "Apartado del ahorro anterior", [800_00, closed, payroll]);
  return templates;
}
