import type { ChartOfAccounts } from "@dwd-jev/shared";
import { useQuery } from "@tanstack/react-query";
import { type AccountOption, accountOptions } from "../account-options";
import { chartOfAccountsQueries } from "../api/chart-of-accounts-queries";

/** What an account picker lists, or why it can't. */
export interface AccountOptionsState {
  options: AccountOption[];
  isLoading: boolean;
  error: unknown;
  retry: () => void;
}

// Module-level, so React Query reruns it only when the chart changes.
const activeOptions = (accounts: ChartOfAccounts[]) =>
  accountOptions(accounts.filter((account) => account.deactivatedAt === null));

const allOptions = (accounts: ChartOfAccounts[]) => {
  const inactive = new Set(
    accounts.filter((account) => account.deactivatedAt !== null).map((account) => account.id),
  );
  return accountOptions(accounts).map((option) =>
    inactive.has(option.id) ? { ...option, inactive: true as const } : option,
  );
};

/** The accounts a picker offers: active ones (what a JEV row can pick), or all, marked. */
export function useAccountOptions({ includeInactive = false } = {}): AccountOptionsState {
  // The whole chart, so the pickers and the chart page share one download.
  const { data, isFetching, error, refetch } = useQuery({
    ...chartOfAccountsQueries.list({ includeInactive: true }),
    select: includeInactive ? allOptions : activeOptions,
  });

  return {
    options: data ?? NO_OPTIONS,
    isLoading: !data && isFetching,
    error: data ? null : error,
    retry: () => refetch(),
  };
}

const NO_OPTIONS: AccountOption[] = [];
