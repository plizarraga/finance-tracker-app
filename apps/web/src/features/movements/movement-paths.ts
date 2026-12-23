import type { Movement } from "contract";

export const MOVEMENTS_PATH = "/movimientos";
/** Hija de Movimientos, para que su pestaña siga activa. */
export const SEARCH_PATH = `${MOVEMENTS_PATH}/buscar`;

/** Lo de una cuenta en el mes actual, con su suma. */
export const accountMovementsPath = (accountId: string) => `${SEARCH_PATH}?cuenta=${accountId}`;

/** Lo de una categoría en un mes, con su suma. */
export const categoryMovementsPath = (categoryId: string, month: string) =>
  `${SEARCH_PATH}?categoria=${categoryId}&mes=${month}`;

export const MOVEMENT_ROUTE = `${MOVEMENTS_PATH}/:id`;
export const movementPath = (id: string) => `${MOVEMENTS_PATH}/${id}`;
/** El enlace lleva el movimiento: la API no tiene cómo pedir uno solo. */
export type MovementLinkState = { movement?: Movement };
