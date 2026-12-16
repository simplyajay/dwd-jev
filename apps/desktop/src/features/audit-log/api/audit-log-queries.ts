import type { AuditLogListInput } from "@dwd-jev/shared";
import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import { api } from "@/lib/api";

const all = ["audit-logs"] as const;

export const auditLogQueries = {
  /** Prefix of every audit log query. */
  all,
  /** Prefix of the lists; saves that write an entry reset it. */
  lists: [...all, "list"] as const,
  list: (input: AuditLogListInput) =>
    queryOptions({
      queryKey: [...auditLogQueries.lists, input],
      queryFn: () => api.auditLogs.list(input),
      placeholderData: keepPreviousData,
    }),
};
