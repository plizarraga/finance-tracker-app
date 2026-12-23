import { Banknote, CreditCard, Landmark, Ticket, TrendingUp } from "lucide-react";
import { expect, test } from "vite-plus/test";
import { makeAccount } from "@/features/movements/test/movement.factory";
import { accountLook } from "./account-look.ts";

test.each([
  ["checking", false, Landmark, "Cuenta de banco"],
  ["checking", true, TrendingUp, "Da rendimientos"],
  ["cash", false, Banknote, "Efectivo"],
  ["voucher", false, Ticket, "Vales"],
  ["investment", false, TrendingUp, "Inversión"],
  ["investment", true, TrendingUp, "Da rendimientos"],
  ["credit", false, CreditCard, "Tarjeta de crédito"],
] as const)("una de tipo %s, con rendimientos en %s", (kind, earnsYield, icon, detail) => {
  expect(accountLook(makeAccount("1", "Nómina", { kind, earnsYield }))).toEqual({ icon, detail });
});
