import { screen, within } from "@testing-library/react";
import { buildMovement } from "@/features/movements/test/movement.factory";
import { button, follow, tap, title } from "@/test/actions";
import { openApp } from "@/test/open-app";
import { cardApi, type CardApiOptions } from "./card-api.ts";
import { buildCard } from "./card.factory.ts";
import { ASKS_MORE, BALANCED, CARD, CASH, PAGE } from "./december-card.ts";

/** Abre la tarjeta. Devuelve su API de mentira, y `router`. */
export function openCard(options?: CardApiOptions) {
  const api = cardApi(options);
  return { ...api, router: openApp(PAGE) };
}

/** Las fechas que se leen en la línea, en orden. */
export const dates = async () =>
  within(await screen.findByRole("list", { name: "Fechas del corte" }))
    .getAllByRole("listitem")
    .map(({ textContent }) => textContent);

/** Abre «¿Cuánto te pide «Azul»?» desde la tarjeta. */
export async function openCapture(options?: CardApiOptions) {
  const opened = openCard(options);
  await follow("Comparar con «Azul»");
  await title("¿Cuánto te pide «Azul»?");
  return opened;
}

/** Un pago anterior a la tarjeta: salió de Efectivo. */
export const LAST_PAYMENT = buildMovement({ type: "transfer", accountId: CASH, toAccountId: CARD });

/** Abre el pago de un corte que cuadra, desde la tarjeta. */
export async function openPayment(
  transfers = [LAST_PAYMENT],
  options: Pick<CardApiOptions, "templates"> = {},
) {
  const card = buildCard({ currentStatement: BALANCED });
  const opened = openCard({ card, transfers, ...options });
  await follow("Ya la pagué");
  await title("¿Cuánto pagaste?");
  if (transfers.length > 0) await button(/Efectivo/);
  return opened;
}

/** Abre «Registrar la que falta» y le pone categoría: solo queda guardar. */
export async function openMissingPurchase() {
  const opened = openCard({ card: buildCard({ currentStatement: ASKS_MORE }) });
  await follow("Registrar la que falta");
  await tap("Categoría");
  await tap("Comida");
  return opened;
}

/** En qué se reparte el límite, y lo que se debe. */
export const facts = async (section = "Límite de $50,000") =>
  within(await screen.findByRole("region", { name: section }))
    .getAllByRole("listitem")
    .map(({ textContent }) => textContent);
