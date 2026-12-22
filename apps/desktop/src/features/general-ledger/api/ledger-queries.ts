import type { LedgerEntriesQuery, LedgerQuery } from "@dwd-jev/shared";
import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import { api } from "@/lib/api";

const all = ["ledger"] as const;

export const ledgerQueries = {
  /** Prefix of every ledger query; JEV saves reset it. */
  all,
  account: (input: LedgerQuery) =>
    queryOptions({
      queryKey: [...all, "account", input],
      queryFn: () => api.ledger.get(input),
      placeholderData: keepPreviousData,
    }),
  /** The JEVs behind one month's journal row. */
  entries: (input: LedgerEntriesQuery) =>
    queryOptions({
      queryKey: [...all, "entries", input],
      queryFn: () => api.ledger.entries(input),
    }),
};
