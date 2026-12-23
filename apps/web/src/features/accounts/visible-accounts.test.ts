import type { Account } from "contract";
import { expect, test } from "vite-plus/test";
import { buildAccount } from "./test/account.factory.ts";
import { visibleAccounts } from "./visible-accounts.ts";

const account = (name: string, balanceCents: number, change: Partial<Account> = {}) =>
  buildAccount({ id: name, name, balanceCents, ...change });

const names = (accounts: Account[]) => accounts.map(({ name }) => name);

test("respeta el orden de la API y deja las de crédito aparte", () => {
  const list = [
    account("Tarjeta", -100, { kind: "credit" }),
    account("Nómina", 100),
    account("Efectivo", 0),
  ];

  const { money, cards } = visibleAccounts(list);

  expect(names(money)).toEqual(["Nómina", "Efectivo"]);
  expect(names(cards)).toEqual(["Tarjeta"]);
});

test("una archivada solo se ve si su saldo no es cero", () => {
  const list = [
    account("Nómina", 100),
    account("Cerrada", 0, { archived: true }),
    account("Olvidada", -5, { archived: true }),
  ];

  const { money } = visibleAccounts(list);

  expect(names(money)).toEqual(["Nómina", "Olvidada"]);
});

test("el total es la suma de lo que se ve, con lo que se debe restado", () => {
  const list = [
    account("Nómina", 100_00),
    account("Olvidada", 20_00, { archived: true }),
    account("Tarjeta", -30_00, { kind: "credit" }),
  ];

  const { totalCents } = visibleAccounts(list);

  expect(totalCents).toBe(90_00);
});
