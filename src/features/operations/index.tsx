import React from "react";
import { Screen, Empty } from "../../ui";
import { ShiftsScreen } from "./shifts";
import { BillingScreen, ProductsScreen, SalesScreen } from "./commerce";
import { DipScreen, DsrScreen } from "./tanks";
import { StockScreen } from "./stock";

export function OperationsScreen({ module }: { module: string }) {
  switch (module) {
    case "my-shift": case "shifts": return <ShiftsScreen mine={module === "my-shift"} />;
    case "dsr": return <DsrScreen />;
    case "billing": return <BillingScreen />;
    case "sales": return <SalesScreen />;
    case "dip": return <DipScreen />;
    case "stock-variation": return <StockScreen />;
    case "lube": return <ProductsScreen />;
    default: return <Screen title="Operations"><Empty text="Choose an operations module." /></Screen>;
  }
}
