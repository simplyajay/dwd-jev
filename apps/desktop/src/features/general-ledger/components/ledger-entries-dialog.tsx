import {
  CKDJ_MODE_LABELS,
  type CkdjMode,
  JOURNAL_TYPE_LABELS,
  type JournalType,
  type LedgerAccount,
  type LedgerEntry,
} from "@dwd-jev/shared";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";
import { createDataGridColumnHelper, DataGrid } from "@/components/data-grid/data-grid";
import { TruncatedText } from "@/components/truncated-text";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { SettingsLoadError } from "@/features/settings/components/settings-section";
import { formatDateOnly } from "@/lib/dates";
import { formatCents } from "@/lib/money";
import { ledgerQueries } from "../api/ledger-queries";
import { ledgerReference, MONTH_NAMES } from "../labels";

/** A month's journal row in the ledger. */
export interface LedgerDrill {
  month: number;
  journalType: JournalType;
  /** A CkDJ row's mode, so it lists only that mode's JEVs; null for other journals. */
  ckdjMode: CkdjMode | null;
}

interface LedgerEntriesDialogProps {
  account: LedgerAccount;
  year: number;
  /** Null when closed. */
  drill: LedgerDrill | null;
  onClose: () => void;
}

/** The JEVs behind one ledger row; each opens its JEV. */
export function LedgerEntriesDialog({ account, year, drill, onClose }: LedgerEntriesDialogProps) {
  return (
    <Dialog open={drill !== null} onOpenChange={(open) => !open && onClose()}>
      {drill && (
        <DialogContent className="sm:max-w-3xl">
          <LedgerEntries account={account} year={year} drill={drill} />
        </DialogContent>
      )}
    </Dialog>
  );
}

const column = createDataGridColumnHelper<LedgerEntry>();
const entryId = (entry: LedgerEntry) => entry.jevId;
const amountOrBlank = (cents: bigint) => (cents === 0n ? "" : formatCents(cents));

const COLUMNS = [
  column.accessor("jevDate", {
    header: "Date",
    size: 120,
    cell: (cell) => <span className="tabular-nums">{formatDateOnly(cell.getValue())}</span>,
  }),
  column.accessor("jevNumber", {
    header: "JEV No.",
    size: 150,
    cell: (cell) => <TruncatedText text={cell.getValue()} className="tabular-nums" />,
  }),
  column.accessor("description", {
    header: "Description",
    size: 128,
    meta: { grow: true },
    cell: (cell) => <TruncatedText text={cell.getValue()} />,
  }),
  column.accessor("debit", {
    header: "Debit",
    size: 120,
    meta: { align: "right" },
    cell: (cell) => <span className="tabular-nums">{amountOrBlank(cell.getValue())}</span>,
  }),
  column.accessor("credit", {
    header: "Credit",
    size: 120,
    meta: { align: "right" },
    cell: (cell) => <span className="tabular-nums">{amountOrBlank(cell.getValue())}</span>,
  }),
];

function LedgerEntries({
  account,
  year,
  drill,
}: Omit<LedgerEntriesDialogProps, "drill" | "onClose"> & { drill: LedgerDrill }) {
  const navigate = useNavigate();
  const { month, journalType, ckdjMode } = drill;
  const { data, isPending, isFetching, isError, error, refetch } = useQuery(
    ledgerQueries.entries({
      chartOfAccountsId: account.id,
      year,
      month,
      journalType,
      ...(ckdjMode && { ckdjMode }),
    }),
  );
  const loading = isPending || (isError && isFetching);
  const openJev = useCallback(
    (entry: LedgerEntry) =>
      navigate({
        to: "/jevs/$jevId",
        params: { jevId: entry.jevId },
        search: { from: "ledger" },
      }),
    [navigate],
  );

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {ledgerReference(journalType, month)} · {MONTH_NAMES[month - 1]} {year}
        </DialogTitle>
        <DialogDescription>
          {JOURNAL_TYPE_LABELS[journalType]} JEVs
          {ckdjMode && ` paid by ${CKDJ_MODE_LABELS[ckdjMode].toLowerCase()}`} posted to{" "}
          {account.accountCode} · {account.accountName}. Open one to see it.
        </DialogDescription>
      </DialogHeader>
      {isError && !loading ? (
        <SettingsLoadError error={error} onRetry={() => refetch()} />
      ) : (
        <DataGrid
          label="JEVs in this row"
          columns={COLUMNS}
          data={data ?? []}
          getRowId={entryId}
          isLoading={loading}
          loadingIndicator="spinner"
          emptyMessage="No JEVs found. They may have changed since the ledger loaded."
          onRowClick={openJev}
          className="max-h-[60vh]"
        />
      )}
    </>
  );
}
