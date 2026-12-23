import type { Movement } from "contract";

export const MOVEMENTS_PATH = "/movimientos";
/** Hija de Movimientos, para que su pestaña siga activa. */
export const SEARCH_PATH = `${MOVEMENTS_PATH}/buscar`;

export const MOVEMENT_ROUTE = `${MOVEMENTS_PATH}/:id`;
export const movementPath = (id: string) => `${MOVEMENTS_PATH}/${id}`;
/** El enlace lleva el movimiento: la API no tiene cómo pedir uno solo. */
export type MovementLinkState = { movement?: Movement };
