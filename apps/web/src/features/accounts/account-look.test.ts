import { Banknote, CreditCard, Landmark, Ticket, TrendingUp } from "lucide-react";
import { expect, test } from "vite-plus/test";
import { buildAccount } from "@/features/accounts/test/account.factory";
import { accountLook } from "./account-look.ts";

test.each([
  ["checking", false, Landmark, "Cuenta de banco"],
  ["checking", true, Landmark, "Banco · Da rendimientos"],
  ["cash", false, Banknote, "Efectivo"],
  ["voucher", false, Ticket, "Vales"],
  ["investment", false, TrendingUp, "Inversión"],
  ["investment", true, TrendingUp, "Inversión · Da rendimientos"],
  ["credit", false, CreditCard, "Tarjeta de crédito"],
] as const)("una de tipo %s, con rendimientos en %s", (kind, earnsYield, icon, detail) => {
  expect(accountLook(buildAccount({ id: "1", name: "Nómina", kind, earnsYield }))).toEqual({
    icon,
    detail,
  });
});
