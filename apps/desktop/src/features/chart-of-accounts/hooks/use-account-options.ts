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

/** The active accounts a JEV row can pick. */
export function useAccountOptions(): AccountOptionsState {
  // The whole chart, so the pickers and the chart page share one download.
  const { data, isFetching, error, refetch } = useQuery({
    ...chartOfAccountsQueries.list({ includeInactive: true }),
    select: activeOptions,
  });

  return {
    options: data ?? NO_OPTIONS,
    isLoading: !data && isFetching,
    error: data ? null : error,
    retry: () => refetch(),
  };
}

const NO_OPTIONS: AccountOption[] = [];
