import {
  ACCOUNT_TYPE_LABELS,
  type EntryType,
  JOURNAL_TYPE_CODES,
  type Ledger,
  type LedgerAccount,
  type LedgerMonth,
} from "@dwd-jev/shared";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Loader2Icon } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useState } from "react";
import { SettingsLoadError } from "@/features/settings/components/settings-section";
import { formatBalanceCents, formatCents } from "@/lib/money";
import { cn } from "@/lib/utils";
import { ledgerQueries } from "../api/ledger-queries";
import { ledgerReference, MONTH_NAMES } from "../labels";
import { type LedgerDrill, LedgerEntriesDialog } from "./ledger-entries-dialog";

const SIDE_LABELS: Record<EntryType, string> = { debit: "Debit", credit: "Credit" };

const HEAD =
  "sticky top-0 z-10 h-10 border-b bg-card px-4 font-medium text-table-header text-xs uppercase tracking-wide";
const CELL = "h-11 border-table-divider border-b px-4";
const AMOUNT = "text-right tabular-nums";
const TOTAL_ROW = "bg-muted/50 font-medium";
const CLICKABLE_ROW =
  "cursor-pointer outline-none hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-inset";

const amountOrBlank = (cents: bigint) => (cents === 0n ? "" : formatCents(cents));

/** One account's ledger for one year: its heading, then the table. */
export function LedgerView({ accountId, year }: { accountId: string; year: number }) {
  const { data, isPending, isFetching, isPlaceholderData, isError, error, refetch } = useQuery(
    ledgerQueries.account({ chartOfAccountsId: accountId, year }),
  );
  // A new account or year (or a retry after an error) shows the spinner; a refresh keeps the rows.
  const loading = isPending || isPlaceholderData || (isError && isFetching);
  // The previous year's heading stays while the next year loads, but not another account's.
  const account = data?.account.id === accountId ? data.account : undefined;
  const [drill, setDrill] = useState<LedgerDrill | null>(null);
  const navigate = useNavigate();
  const openBeginningBalance = (jevId: string) =>
    navigate({ to: "/jevs/$jevId", params: { jevId }, search: { from: "ledger" } });

  if (isError && !loading) return <SettingsLoadError error={error} onRetry={() => refetch()} />;

  return (
    <>
      {account && <LedgerHeading account={account} />}
      <div className="min-h-0 flex-1 overflow-auto rounded-xl border bg-card">
        <table
          aria-label="General ledger"
          aria-busy={loading}
          className="w-full border-separate border-spacing-0 text-sm [&_tbody_tr:last-child>td]:border-b-0"
        >
          <colgroup>
            <col className="w-36" />
            <col />
            <col className="w-28" />
            <col className="w-40" />
            <col className="w-40" />
            <col className="w-40" />
          </colgroup>
          <thead>
            <tr>
              <th className={cn(HEAD, "text-left")}>Month</th>
              <th className={cn(HEAD, "text-left")}>Particulars</th>
              <th className={cn(HEAD, "text-left")}>Ref</th>
              <th className={cn(HEAD, "text-right")}>Debit</th>
              <th className={cn(HEAD, "text-right")}>Credit</th>
              <th className={cn(HEAD, "text-right")}>Balance</th>
            </tr>
          </thead>
          <tbody>
            {loading || !data ? (
              <SpanningRow>
                <Loader2Icon
                  role="status"
                  aria-label="Loading the ledger"
                  className="mx-auto size-8 animate-spin"
                />
              </SpanningRow>
            ) : (
              <LedgerRows
                ledger={data}
                onOpenRow={setDrill}
                onOpenBeginningBalance={openBeginningBalance}
              />
            )}
          </tbody>
        </table>
      </div>
      {account && (
        <LedgerEntriesDialog
          account={account}
          year={year}
          drill={drill}
          onClose={() => setDrill(null)}
        />
      )}
    </>
  );
}

interface ClickableRowProps {
  onOpen: () => void;
  children: ReactNode;
}

/** A row that opens something on click, Enter or Space. */
function ClickableRow({ onOpen, children }: ClickableRowProps) {
  const onKeyDown = (event: KeyboardEvent<HTMLTableRowElement>) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault(); // Space would scroll the table
    onOpen();
  };
  return (
    <tr tabIndex={0} className={CLICKABLE_ROW} onClick={onOpen} onKeyDown={onKeyDown}>
      {children}
    </tr>
  );
}

function LedgerHeading({ account }: { account: LedgerAccount }) {
  return (
    <div className="min-w-0">
      <h2 className="flex items-center gap-2 font-semibold">
        <span className="truncate">
          {account.accountCode} · {account.accountName}
        </span>
        {account.deactivatedAt && (
          <span className="shrink-0 rounded-md border px-1.5 py-0.5 font-normal text-muted-foreground text-xs">
            Inactive
          </span>
        )}
      </h2>
      <p className="text-muted-foreground text-sm">
        {ACCOUNT_TYPE_LABELS[account.accountType]} · Normal balance:{" "}
        {SIDE_LABELS[account.normalBalance]}
      </p>
    </div>
  );
}

function SpanningRow({ children }: { children: ReactNode }) {
  return (
    <tr>
      <td colSpan={6} className="h-40 p-6 text-center text-muted-foreground">
        {children}
      </td>
    </tr>
  );
}

interface LedgerRowsProps {
  ledger: Ledger;
  onOpenRow: (drill: LedgerDrill) => void;
  onOpenBeginningBalance: (jevId: string) => void;
}

function LedgerRows({ ledger, onOpenRow, onOpenBeginningBalance }: LedgerRowsProps) {
  const { beginningBalance, months, year } = ledger;
  if (!beginningBalance && months.length === 0)
    return <SpanningRow>No entries in {year}.</SpanningRow>;

  return (
    <>
      {beginningBalance ? (
        <ClickableRow onOpen={() => onOpenBeginningBalance(beginningBalance.jevId)}>
          <td className={CELL} />
          <td className={CELL}>Beginning balance</td>
          <td className={CELL}>{JOURNAL_TYPE_CODES.gj}</td>
          <td className={cn(CELL, AMOUNT)}>{amountOrBlank(beginningBalance.debit)}</td>
          <td className={cn(CELL, AMOUNT)}>{amountOrBlank(beginningBalance.credit)}</td>
          <td className={cn(CELL, AMOUNT)}>{formatBalanceCents(beginningBalance.balance)}</td>
        </ClickableRow>
      ) : (
        <tr>
          <td className={CELL} />
          <td colSpan={5} className={cn(CELL, "text-muted-foreground")}>
            No beginning balance for {year}
          </td>
        </tr>
      )}
      {months.map((month) => (
        <MonthRows key={month.month} month={month} onOpenRow={onOpenRow} />
      ))}
      <TotalRow
        label={`Total for ${year}`}
        debit={ledger.debitTotal}
        credit={ledger.creditTotal}
        balance={ledger.balance}
      />
    </>
  );
}

interface MonthRowsProps {
  month: LedgerMonth;
  onOpenRow: (drill: LedgerDrill) => void;
}

function MonthRows({ month, onOpenRow }: MonthRowsProps) {
  const name = MONTH_NAMES[month.month - 1];
  return (
    <>
      {month.rows.map((row, index) => (
        <ClickableRow
          key={`${row.journalType}-${row.entryType}`}
          onOpen={() => onOpenRow({ month: month.month, journalType: row.journalType })}
        >
          <td className={CELL}>{index === 0 && name}</td>
          <td className={CELL} />
          <td className={cn(CELL, "tabular-nums")}>
            {ledgerReference(row.journalType, month.month)}
          </td>
          <td className={cn(CELL, AMOUNT)}>
            {row.entryType === "debit" && formatCents(row.amount)}
          </td>
          <td className={cn(CELL, AMOUNT)}>
            {row.entryType === "credit" && formatCents(row.amount)}
          </td>
          <td className={CELL} />
        </ClickableRow>
      ))}
      <TotalRow
        label={`Total for ${name}`}
        debit={month.debitTotal}
        credit={month.creditTotal}
        balance={month.balance}
      />
    </>
  );
}

interface TotalRowProps {
  label: string;
  debit: bigint;
  credit: bigint;
  balance: bigint;
}

function TotalRow({ label, debit, credit, balance }: TotalRowProps) {
  return (
    <tr className={TOTAL_ROW}>
      <td className={CELL} />
      <td className={CELL}>{label}</td>
      <td className={CELL} />
      <td className={cn(CELL, AMOUNT)}>{formatCents(debit)}</td>
      <td className={cn(CELL, AMOUNT)}>{formatCents(credit)}</td>
      <td className={cn(CELL, AMOUNT)}>{formatBalanceCents(balance)}</td>
    </tr>
  );
}
