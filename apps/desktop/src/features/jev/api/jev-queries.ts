import type { JevByMonthInput } from "@dwd-jev/shared";
import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import { api } from "@/lib/api";

const all = ["jevs"] as const;

export const jevQueries = {
  /** Prefix of every JEV query. */
  all,
  /** Prefix of the month lists; the user's own saves reset it. */
  lists: [...all, "by-month"] as const,
  /** Prefixes of single JEVs, live and deleted. */
  details: [...all, "detail"] as const,
  deletedDetails: [...all, "deleted"] as const,
  byMonth: (input: JevByMonthInput) =>
    queryOptions({
      queryKey: [...jevQueries.lists, input],
      queryFn: () => api.jevs.listByMonth(input),
      placeholderData: keepPreviousData,
    }),
  /** The years that have JEVs. */
  years: () =>
    queryOptions({
      queryKey: [...jevQueries.all, "years"],
      queryFn: () => api.jevs.listYears(),
    }),
  detail: (id: string) =>
    queryOptions({
      queryKey: [...jevQueries.details, id],
      queryFn: () => api.jevs.get(id),
    }),
  /** A deleted JEV, as the audit log shows it. */
  deleted: (id: string) =>
    queryOptions({
      queryKey: [...jevQueries.deletedDetails, id],
      queryFn: () => api.jevs.get(id, { includeDeleted: true }),
    }),
  /** Revisions never change. */
  revision: (id: string) =>
    queryOptions({
      queryKey: [...jevQueries.all, "revision", id],
      queryFn: () => api.jevs.getRevision(id),
      staleTime: Number.POSITIVE_INFINITY,
    }),
};
