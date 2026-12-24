import { buildAccount } from "@/features/accounts/test/account.factory";
import { buildCategory } from "@/features/categories/test/category.factory";
import { testId } from "@/test/test-id";
import { buildTemplate } from "./template.factory.ts";

/** Las plantillas, cuentas y categorías con las que se registra el 22 de diciembre. */
export const TODAY = "2026-12-22";
export const NOON = new Date(`${TODAY}T12:00:00`);

export const CHECKING = testId(101);
export const CASH = testId(102);
export const ARCHIVED_ACCOUNT = testId(103);
export const ACCOUNTS = [
  buildAccount({ id: CHECKING, name: "Nómina" }),
  buildAccount({ id: CASH, name: "Efectivo" }),
  buildAccount({ id: ARCHIVED_ACCOUNT, name: "Vieja", archived: true }),
];

export const SERVICES = testId(201);
export const FOOD = testId(202);
export const ARCHIVED_CATEGORY = testId(204);
export const CATEGORIES = [
  buildCategory({ id: SERVICES, name: "Servicios" }),
  buildCategory({ id: FOOD, name: "Comida" }),
  buildCategory({ id: testId(203), name: "Sueldo", kind: "income" }),
  buildCategory({ id: ARCHIVED_CATEGORY, name: "Antigua", archived: true }),
];

/** No se repite. */
export const PHONE = buildTemplate({ name: "Celular", cents: 30_000 });
/** Toca hoy. */
export const PHONE_DUE = { ...PHONE, repeatMonths: 1, nextDate: TODAY, anchorDay: 22 };
/** Toca en 7 días: registrarla hoy la adelanta. */
export const RENT_SOON = buildTemplate({
  id: testId(305),
  name: "Renta",
  cents: 800_000,
  repeatMonths: 1,
  nextDate: "2026-12-29",
  anchorDay: 29,
});
/** Toca en 10 días: registrarla hoy no la adelanta, salvo que se diga. */
export const RENT_FAR = { ...RENT_SOON, nextDate: "2027-01-01", anchorDay: 1 };
export const COFFEE = buildTemplate({
  id: testId(302),
  name: "Café",
  cents: 5_750,
  lastUsedAt: 9,
});
/** Pregunta el monto cada vez. */
export const GROCERIES = buildTemplate({
  id: testId(303),
  name: "Despensa",
  cents: null,
  lastUsedAt: 8,
});
