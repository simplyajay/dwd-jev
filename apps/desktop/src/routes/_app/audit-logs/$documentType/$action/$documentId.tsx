import { createFileRoute } from "@tanstack/react-router";
import { AuditLogDetailPage } from "@/features/audit-log/components/audit-log-detail-page";
import { prefetchAuditEntry } from "@/features/audit-log/prefetch-entry";

export const Route = createFileRoute("/_app/audit-logs/$documentType/$action/$documentId")({
  staticData: { title: "Audit Log" },
  // Starts loading during navigation or on hover, without holding the page back.
  loader: ({ context, params }) => prefetchAuditEntry(context.queryClient, params),
  component: AuditLogDetailPage,
});
