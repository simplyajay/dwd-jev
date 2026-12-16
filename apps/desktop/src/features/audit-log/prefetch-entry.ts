import { AuditActionSchema, DocumentTypeSchema } from "@dwd-jev/shared";
import type { QueryClient } from "@tanstack/react-query";
import { chartOfAccountsQueries } from "@/features/chart-of-accounts/api/chart-of-accounts-queries";
import { jevQueries } from "@/features/jev/api/jev-queries";

interface EntryParams {
  documentType: string;
  action: string;
  documentId: string;
}

/** Starts loading what an entry's page shows (see JevEntry and AccountEntry); doesn't wait. */
export function prefetchAuditEntry(queryClient: QueryClient, params: EntryParams): void {
  const documentType = DocumentTypeSchema.safeParse(params.documentType).data;
  const action = AuditActionSchema.safeParse(params.action).data;
  const id = params.documentId;

  if (documentType === "jev") {
    if (action === "create" || action === "update")
      void queryClient.prefetchQuery(jevQueries.revision(id));
    else if (action === "delete") void queryClient.prefetchQuery(jevQueries.deleted(id));
  } else if (documentType === "account") {
    if (action === "create" || action === "update")
      void queryClient.prefetchQuery(chartOfAccountsQueries.revision(id));
    else if (action === "deactivate" || action === "reactivate")
      void queryClient.prefetchQuery(chartOfAccountsQueries.detail(id));
    else if (action === "import") void queryClient.prefetchQuery(chartOfAccountsQueries.import(id));
  }
}
