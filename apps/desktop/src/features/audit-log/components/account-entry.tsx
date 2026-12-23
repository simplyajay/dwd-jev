import type { AuditAction, ChartOfAccountsImport, ImportSkipReason } from "@dwd-jev/shared";
import { useQuery } from "@tanstack/react-query";
import { useRouterState } from "@tanstack/react-router";
import { useState } from "react";
import { DetailItem } from "@/components/detail-item";
import { Skeleton } from "@/components/ui/skeleton";
import { accountTypeText } from "@/features/chart-of-accounts/account-labels";
import { chartOfAccountsQueries } from "@/features/chart-of-accounts/api/chart-of-accounts-queries";
import { AccountDetails } from "@/features/chart-of-accounts/components/account-details";
import { AccountTable } from "@/features/chart-of-accounts/components/account-table";
import { ByLine } from "@/features/jev/components/jev-page-header";
import { JevSection } from "@/features/jev/components/jev-section";
import { formatDateTime } from "@/lib/dates";
import { ACTION_LABELS } from "../labels";
import {
  ChangedFieldLegend,
  EntryLayout,
  EntryLoading,
  type Side,
  UnknownEntry,
  VersionToggle,
} from "./entry-layout";

/** A create or update shows its revision, an import its rows, and the rest the account today. */
export function AccountEntry({ action, documentId }: { action: AuditAction; documentId: string }) {
  switch (action) {
    case "create":
    case "update":
      return <AccountRevision revisionId={documentId} />;
    case "deactivate":
    case "reactivate":
      return <AccountStatusChange action={action} accountId={documentId} />;
    case "import":
      return <AccountImport importId={documentId} />;
    default:
      return <UnknownEntry />;
  }
}

function AccountSkeleton() {
  return (
    <div role="status" aria-label="Loading account">
      <Skeleton className="h-32 rounded-xl" />
    </div>
  );
}

function AccountRevision({ revisionId }: { revisionId: string }) {
  const { data, error, refetch } = useQuery(chartOfAccountsQueries.revision(revisionId));
  const [side, setSide] = useState<Side>("after");

  if (!data) {
    return <EntryLoading error={error} onRetry={() => refetch()} skeleton={<AccountSkeleton />} />;
  }

  const { beforeData: before, afterData: after } = data;
  if (!before) {
    return (
      <EntryLayout summary={<ByLine verb="Created" user={data.updatedBy} at={data.updatedAt} />}>
        <AccountDetails title="Account" account={after} />
      </EntryLayout>
    );
  }

  const unchanged =
    before.accountCode === after.accountCode &&
    before.accountName === after.accountName &&
    before.gso === after.gso &&
    before.isContra === after.isContra;
  return (
    <EntryLayout
      actions={<VersionToggle side={side} onSideChange={setSide} />}
      summary={
        <>
          <ByLine verb="Updated" user={data.updatedBy} at={data.updatedAt} />
          {unchanged ? <span>Nothing was changed in this update.</span> : <ChangedFieldLegend />}
        </>
      }
    >
      <AccountDetails
        title="Account"
        account={side === "after" ? after : before}
        compareTo={side === "after" ? before : after}
      />
    </EntryLayout>
  );
}

/** No version is kept for these, so the account shows as it is now. */
function AccountStatusChange({
  action,
  accountId,
}: {
  action: "deactivate" | "reactivate";
  accountId: string;
}) {
  const { data: account, error, refetch } = useQuery(chartOfAccountsQueries.detail(accountId));
  // Who and when are only on the clicked log row.
  const entry = useRouterState({ select: (state) => state.location.state.auditLogEntry });

  if (!account) {
    return <EntryLoading error={error} onRetry={() => refetch()} skeleton={<AccountSkeleton />} />;
  }

  return (
    <EntryLayout
      summary={
        entry && (
          <ByLine
            verb={ACTION_LABELS[action]}
            user={{ fullName: entry.actorName }}
            at={new Date(entry.at)}
          />
        )
      }
    >
      <AccountDetails title="Current account details" account={account}>
        <DetailItem label="Status">
          {account.deactivatedAt
            ? `Inactive since ${formatDateTime(account.deactivatedAt)}`
            : "Active"}
        </DetailItem>
      </AccountDetails>
    </EntryLayout>
  );
}

const SKIP_REASONS: Record<ImportSkipReason, string> = {
  exists: "Already in the chart",
  inactive: "In the chart, but inactive",
};

function AccountImport({ importId }: { importId: string }) {
  const { data, error, refetch } = useQuery(chartOfAccountsQueries.import(importId));

  if (!data) {
    return <EntryLoading error={error} onRetry={() => refetch()} skeleton={<AccountSkeleton />} />;
  }

  return (
    <EntryLayout summary={<ByLine verb="Imported" user={data.importedBy} at={data.importedAt} />}>
      <div className="space-y-6">
        <JevSection title={`Added (${data.addedCount})`}>
          <AddedAccounts added={data.added} />
        </JevSection>
        {data.skipped.length > 0 && (
          <JevSection title={`Skipped (${data.skippedCount})`}>
            <AccountTable
              label="Skipped accounts"
              extraColumns={["Reason"]}
              rows={data.skipped.map((account) => ({
                key: account.accountCode,
                accountCode: account.accountCode,
                accountName: account.accountName,
                extra: [SKIP_REASONS[account.reason]],
              }))}
            />
          </JevSection>
        )}
      </div>
    </EntryLayout>
  );
}

function AddedAccounts({ added }: { added: ChartOfAccountsImport["added"] }) {
  // Few accounts have a GSO, so its column shows only when needed.
  const hasGso = added.some((account) => account.gso);

  return (
    <AccountTable
      label="Added accounts"
      extraColumns={hasGso ? ["Type", "GSO"] : ["Type"]}
      rows={added.map((account) => ({
        key: account.chartOfAccountsId,
        accountCode: account.accountCode,
        accountName: account.accountName,
        extra: [accountTypeText(account), account.gso ?? "—"],
      }))}
    />
  );
}
