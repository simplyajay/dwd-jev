import { AuditActionSchema, DocumentTypeSchema } from "@dwd-jev/shared";
import { getRouteApi } from "@tanstack/react-router";
import { AccountEntry } from "./account-entry";
import { UnknownEntry } from "./entry-layout";
import { JevEntry } from "./jev-entry";

const route = getRouteApi("/_app/audit-logs/$documentType/$action/$documentId");

/** What one audit log row did, by the kind of document it's about. */
export function AuditLogDetailPage() {
  const params = route.useParams();
  const documentType = DocumentTypeSchema.safeParse(params.documentType);
  const action = AuditActionSchema.safeParse(params.action);
  const Entry = documentType.data === "account" ? AccountEntry : JevEntry;

  return (
    <div className="space-y-3">
      {documentType.success && action.success ? (
        <Entry action={action.data} documentId={params.documentId} />
      ) : (
        <UnknownEntry />
      )}
    </div>
  );
}
