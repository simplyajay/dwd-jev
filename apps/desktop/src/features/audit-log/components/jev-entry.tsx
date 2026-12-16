import { type AuditAction, diffJev, type JevRevision, type JevSnapshot } from "@dwd-jev/shared";
import { useQuery } from "@tanstack/react-query";
import { useRouterState } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { jevQueries } from "@/features/jev/api/jev-queries";
import { JevDetails, type JevHighlights } from "@/features/jev/components/jev-details";
import { ByLine, JevDetailsSkeleton } from "@/features/jev/components/jev-page-header";
import {
  ChangedFieldLegend,
  ChangedRowLegend,
  EntryLayout,
  EntryLoading,
  type Side,
  UnknownEntry,
  VersionToggle,
} from "./entry-layout";

/** A create or update shows its revision; a delete shows the deleted JEV. */
export function JevEntry({ action, documentId }: { action: AuditAction; documentId: string }) {
  if (action === "create" || action === "update") return <Revision revisionId={documentId} />;
  if (action === "delete") return <DeletedJev jevId={documentId} />;
  return <UnknownEntry />;
}

function DeletedJev({ jevId }: { jevId: string }) {
  const { data: jev, error, refetch } = useQuery(jevQueries.deleted(jevId));
  // From the clicked log row; without it, the JEV's own delete time.
  const entry = useRouterState({ select: (state) => state.location.state.auditLogEntry });

  if (!jev)
    return (
      <EntryLoading error={error} onRetry={() => refetch()} skeleton={<JevDetailsSkeleton />} />
    );

  const deletedAt = entry ? new Date(entry.at) : jev.deletedAt;
  return (
    <EntryLayout
      summary={
        deletedAt && (
          <ByLine
            verb="Deleted"
            user={entry ? { fullName: entry.actorName } : null}
            at={deletedAt}
          />
        )
      }
    >
      <JevDetails jev={jev} />
    </EntryLayout>
  );
}

function Revision({ revisionId }: { revisionId: string }) {
  const { data: revision, error, refetch } = useQuery(jevQueries.revision(revisionId));

  if (!revision)
    return (
      <EntryLoading error={error} onRetry={() => refetch()} skeleton={<JevDetailsSkeleton />} />
    );
  if (revision.beforeData)
    return <UpdateRevision revision={revision} before={revision.beforeData} />;

  return (
    <EntryLayout
      summary={<ByLine verb="Created" user={revision.updatedBy} at={revision.updatedAt} />}
    >
      <JevDetails jev={revision.afterData} />
    </EntryLayout>
  );
}

function UpdateRevision({ revision, before }: { revision: JevRevision; before: JevSnapshot }) {
  const after = revision.afterData;
  const [side, setSide] = useState<Side>("after");

  // Swapped arguments: paths in the before version, its removed rows as "added".
  const highlights = useMemo(() => {
    const forward = diffJev(before, after);
    const backward = diffJev(after, before);
    return {
      after: { changed: new Set(forward.changed), rows: new Set(forward.added), rowTone: "added" },
      before: {
        changed: new Set(backward.changed),
        rows: new Set(backward.added),
        rowTone: "removed",
      },
    } satisfies Record<Side, JevHighlights>;
  }, [before, after]);

  const marks = highlights[side];
  const unchanged =
    highlights.after.changed.size === 0 &&
    highlights.after.rows.size === 0 &&
    highlights.before.rows.size === 0;

  return (
    <EntryLayout
      actions={<VersionToggle side={side} onSideChange={setSide} />}
      summary={
        <>
          <ByLine verb="Updated" user={revision.updatedBy} at={revision.updatedAt} />
          {unchanged ? (
            <span>Nothing was changed in this update.</span>
          ) : (
            <>
              <ChangedFieldLegend />
              <ChangedRowLegend tone={marks.rowTone} />
            </>
          )}
        </>
      }
    >
      <JevDetails jev={side === "after" ? after : before} highlights={marks} />
    </EntryLayout>
  );
}
