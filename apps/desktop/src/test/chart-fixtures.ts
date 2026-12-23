import { accountTypeFromCode, type ChartOfAccounts, normalBalanceOf } from "@dwd-jev/shared";
import { CLAUDE } from "./jev-fixtures";

/** An active account; its type and normal side follow from the code and `isContra`. */
export function account(
  id: string,
  accountCode: string,
  accountName: string,
  overrides: Partial<ChartOfAccounts> = {},
): ChartOfAccounts {
  const accountType = accountTypeFromCode(accountCode) ?? "asset";
  const isContra = overrides.isContra ?? false;
  return {
    id: `00000000-0000-4000-8000-0000000000${id}`,
    accountCode,
    accountName,
    gso: null,
    isContra,
    accountType,
    normalBalance: normalBalanceOf(accountType, isContra),
    createdAt: new Date("2026-11-01T01:00:00Z"),
    createdBy: CLAUDE,
    lastUpdatedAt: new Date("2026-11-01T01:00:00Z"),
    lastUpdatedBy: CLAUDE,
    deactivatedAt: null,
    deactivatedBy: null,
    ...overrides,
  };
}

// The first two are the accounts SAVED_JEV uses.
export const SUPPLIES = account("a1", "5-02", "Office Supplies");
export const CASH = account("a2", "1-01", "Cash in Bank");
export const INCOME = account("a3", "4-01", "Service Income", { gso: "GSO-77" });

export const CHART = [CASH, INCOME, SUPPLIES];
