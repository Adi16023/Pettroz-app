import React from "react";
import { ErrorNotice, Screen } from "../../ui";
import { useSession } from "../../core/session";
import { CashScreen } from "./cash";
import { CreditScreen } from "./credit";
import { DirectoryScreen } from "./directories";
import { PurchasesScreen } from "./purchases";
import { BankingScreen } from "./banking";
import { CapitalScreen } from "./capital";
import { ExpensesScreen } from "./expenses";
import { ExportsScreen } from "./exports";
import { useFinance } from "./shared";
import { isTenantRole } from "../../core/roles";

export function FinanceScreen({ module }: { module: string }) {
  const { user, outletId } = useSession();
  const { can } = useFinance();
  if (!user || !outletId) return <Screen title="Finance"><ErrorNotice message="Choose an accessible outlet to view financial records." /></Screen>;
  if (user.role === "credit_customer") return ["credit", "ledger"].includes(module) ? <CreditScreen ledger /> :
    <Screen title="Finance"><ErrorNotice message="Your account has read-only access to your own ledger." /></Screen>;
  if (isTenantRole(user.role)) return <Screen title="Finance"><ErrorNotice message="Financial records are not available to admin, HR or employee accounts." /></Screen>;
  if (user.role === "staff" && !(
    (module === "credit" && can("credit_sale")) ||
    (module === "expenses" && (can("expenses") || can("salary_advance"))) ||
    (module === "exports" && can("reports"))
  )) return <Screen title="Finance"><ErrorNotice message="This financial module is not included in your staff permissions." /></Screen>;
  switch (module) {
    case "cash": return <CashScreen />;
    case "credit": return <CreditScreen />;
    case "ledger": return <CreditScreen ledger />;
    case "vendors": return <DirectoryScreen />;
    case "purchases": return <PurchasesScreen />;
    case "banking": return <BankingScreen />;
    case "capital": return <CapitalScreen />;
    case "expenses": return <ExpensesScreen />;
    case "exports": return <ExportsScreen />;
    default: return <Screen title="Finance"><ErrorNotice message="Unknown financial module." /></Screen>;
  }
}
