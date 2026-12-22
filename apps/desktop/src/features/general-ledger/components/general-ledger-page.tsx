import { useQuery } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { useCallback, useEffect } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { AccountOption } from "@/features/chart-of-accounts/account-options";
import { AccountCombobox } from "@/features/chart-of-accounts/components/account-combobox";
import { useAccountOptions } from "@/features/chart-of-accounts/hooks/use-account-options";
import { jevQueries } from "@/features/jev/api/jev-queries";
import { jevYearOptions } from "@/features/jev/jev-list-search";
import {
  type GeneralLedgerSearch,
  rememberGeneralLedgerSearch,
  resolveGeneralLedgerSearch,
} from "../general-ledger-search";
import { LedgerView } from "./ledger-view";

const route = getRouteApi("/_app/general-ledger/");

const accountText = (account: AccountOption) =>
  `${account.accountCode} · ${account.accountName}${account.inactive ? " (inactive)" : ""}`;

export function GeneralLedgerPage() {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const { accountId, year } = resolveGeneralLedgerSearch(search);
  const accounts = useAccountOptions({ includeInactive: true });
  const selected = accounts.options.find((option) => option.id === accountId);
  // Until the years load, or if they can't, the current and selected years are still offered.
  const { data: yearsWithJevs = [] } = useQuery(jevQueries.years());

  useEffect(
    () => rememberGeneralLedgerSearch({ accountId: search.accountId, year: search.year }),
    [search.accountId, search.year],
  );

  const setSearch = useCallback(
    (next: GeneralLedgerSearch) =>
      navigate({ search: (prev) => ({ ...prev, ...next }), replace: true }),
    [navigate],
  );
  const pickAccount = useCallback(
    (account: AccountOption | null) => setSearch({ accountId: account?.id }),
    [setSearch],
  );

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex items-center gap-2">
        <div className="w-md min-w-0">
          <AccountCombobox
            variant="default"
            keepOnLeave
            label="Account"
            placeholder="Find an account by code, name or GSO"
            text={selected ? accountText(selected) : ""}
            selectedId={accountId ?? ""}
            accounts={accounts}
            onPick={pickAccount}
          />
        </div>
        <Select value={String(year)} onValueChange={(value) => setSearch({ year: Number(value) })}>
          <SelectTrigger aria-label="Year" className="w-24">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {jevYearOptions(yearsWithJevs, year).map((option) => (
              <SelectItem key={option} value={String(option)}>
                {option}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {accountId ? (
        <LedgerView accountId={accountId} year={year} />
      ) : (
        <p className="py-12 text-center text-muted-foreground text-sm">
          Pick an account to see its ledger.
        </p>
      )}
    </div>
  );
}
