import type { Account } from "contract";

type Named = Pick<Account, "kind" | "name">;

export function amountQuestion({ kind, name }: Named): string {
  if (kind === "credit") return `¿Cuánto crédito disponible tienes hoy en «${name}»?`;
  return kind === "cash" ? "¿Cuánto efectivo tienes hoy?" : `¿Cuánto hay hoy en «${name}»?`;
}

export const listTitle = ({ kind, name }: Named): string =>
  `Lo que registraste en ${kind === "cash" ? "efectivo" : `«${name}»`}`;

/** El efectivo no tiene dónde consultarse: solo se recuerda. */
export const listInstruction = ({ kind }: Pick<Account, "kind">): string =>
  kind === "cash" ? "Marca los que recuerdas." : "Marca los que ves en tu banco.";
