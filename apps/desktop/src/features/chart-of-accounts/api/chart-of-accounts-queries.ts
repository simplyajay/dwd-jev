import { queryOptions } from "@tanstack/react-query";
import { api } from "@/lib/api";

export const chartOfAccountsQueries = {
  /** Prefix of every chart query, for invalidation. */
  all: ["chart-of-accounts"] as const,
  list: ({ includeInactive }: { includeInactive: boolean }) =>
    queryOptions({
      queryKey: [...chartOfAccountsQueries.all, "list", { includeInactive }],
      queryFn: () => api.chartOfAccounts.list({ includeInactive }),
    }),
  /** One account as it is now, active or not. */
  detail: (id: string) =>
    queryOptions({
      queryKey: [...chartOfAccountsQueries.all, "detail", id],
      queryFn: () => api.chartOfAccounts.get(id, { includeInactive: true }),
    }),
  /** Revisions and imports never change. */
  revision: (id: string) =>
    queryOptions({
      queryKey: [...chartOfAccountsQueries.all, "revision", id],
      queryFn: () => api.chartOfAccounts.getRevision(id),
      staleTime: Number.POSITIVE_INFINITY,
    }),
  import: (id: string) =>
    queryOptions({
      queryKey: [...chartOfAccountsQueries.all, "import", id],
      queryFn: () => api.chartOfAccounts.getImport(id),
      staleTime: Number.POSITIVE_INFINITY,
    }),
};
