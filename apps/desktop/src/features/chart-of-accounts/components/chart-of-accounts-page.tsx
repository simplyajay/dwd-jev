import {
  ACCOUNT_TYPE_LABELS,
  type AccountType,
  AccountTypeSchema,
  type ChartOfAccounts,
} from "@dwd-jev/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { EllipsisIcon, PlusIcon, SearchIcon, UploadIcon } from "lucide-react";
import { useCallback, useDeferredValue, useId, useMemo, useState } from "react";
import { createDataGridColumnHelper, DataGrid } from "@/components/data-grid/data-grid";
import { PasswordConfirmDialog } from "@/components/password-confirm-dialog";
import { Tag } from "@/components/tag";
import { TruncatedText } from "@/components/truncated-text";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { auditLogQueries } from "@/features/audit-log/api/audit-log-queries";
import { useCurrentUser } from "@/features/auth/auth-context";
import { ledgerQueries } from "@/features/general-ledger/api/ledger-queries";
import { useRememberedGeneralLedgerSearch } from "@/features/general-ledger/general-ledger-search";
import { jevQueries } from "@/features/jev/api/jev-queries";
import { SettingsLoadError } from "@/features/settings/components/settings-section";
import { isAdmin } from "@/features/settings/settings-tabs";
import { api, type ChartOfAccountsBody } from "@/lib/api";
import { cn } from "@/lib/utils";
import { searchChart } from "../account-options";
import { chartOfAccountsQueries } from "../api/chart-of-accounts-queries";
import { AccountFormDialog } from "./account-form-dialog";
import { ImportDialog } from "./import-dialog";

const column = createDataGridColumnHelper<ChartOfAccounts>();

const isInactive = (account: ChartOfAccounts) => account.deactivatedAt !== null;
const accountId = (account: ChartOfAccounts) => account.id;
const accountGroup = (account: ChartOfAccounts) => ACCOUNT_TYPE_LABELS[account.accountType];

type StatusChange = "deactivate" | "reactivate";

/** The whole chart, grouped by account type; searchable by code or name. Administrators edit it. */
export function ChartOfAccountsPage() {
  const inactiveId = useId();
  const canEdit = isAdmin(useCurrentUser());
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [type, setType] = useState<AccountType | "all">("all");
  const [showInactive, setShowInactive] = useState(false);
  // Typing stays responsive while a long chart is filtered.
  const deferredSearch = useDeferredValue(search);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ChartOfAccounts | null>(null);
  const [statusOpen, setStatusOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [statusChange, setStatusChange] = useState<{
    change: StatusChange;
    account: ChartOfAccounts;
  } | null>(null);

  const openForm = useCallback((account: ChartOfAccounts | null) => {
    setEditing(account);
    setFormOpen(true);
  }, []);
  const openStatusChange = useCallback((change: StatusChange, account: ChartOfAccounts) => {
    setStatusChange({ change, account });
    setStatusOpen(true);
  }, []);

  // Accounts show up in JEVs and ledgers, and changes write audit log entries. JEV lists
  // and revisions hold no live account data.
  const reload = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: chartOfAccountsQueries.all }),
      queryClient.invalidateQueries({ queryKey: jevQueries.details }),
      queryClient.invalidateQueries({ queryKey: jevQueries.deletedDetails }),
      queryClient.invalidateQueries({ queryKey: ledgerQueries.all }),
      queryClient.resetQueries({ queryKey: auditLogQueries.lists }),
    ]);
  const save = async (body: ChartOfAccountsBody) => {
    await (editing
      ? api.chartOfAccounts.update(editing.id, body)
      : api.chartOfAccounts.create(body));
    await reload();
  };
  const changeStatus = async (password: string) => {
    if (!statusChange) return;
    const { change, account } = statusChange;
    await api.chartOfAccounts[change](account.id, password);
    await reload();
  };

  // Inactive ones are always fetched, so the checkbox needs no new request.
  const { data, isFetching, isError, error, refetch } = useQuery(
    chartOfAccountsQueries.list({ includeInactive: true }),
  );
  const loading = !data && isFetching;

  const accounts = useMemo(() => {
    const shown = (data ?? []).filter(
      (account) =>
        (showInactive || !isInactive(account)) && (type === "all" || account.accountType === type),
    );
    // Code order is also type order, since the first digit sets the type.
    const sorted = [...shown].sort((a, b) => a.accountCode.localeCompare(b.accountCode));
    return searchChart(sorted, deferredSearch);
  }, [data, showInactive, type, deferredSearch]);

  const columns = useMemo(
    () => [
      column.accessor("accountCode", {
        header: "Account code",
        size: 176,
        cell: (cell) => <span className="tabular-nums">{cell.getValue()}</span>,
      }),
      column.accessor("accountName", {
        header: "Account name",
        size: 240,
        meta: { grow: true },
        cell: (cell) =>
          cell.row.original.isContra ? (
            <span className="flex min-w-0 items-center gap-2">
              <TruncatedText text={cell.getValue()} className="min-w-0" />
              <Tag>Contra</Tag>
            </span>
          ) : (
            <TruncatedText text={cell.getValue()} />
          ),
      }),
      ...(showInactive
        ? [
            column.display({
              id: "status",
              header: "Status",
              size: 128,
              cell: (cell) => <AccountStatus inactive={isInactive(cell.row.original)} />,
            }),
          ]
        : []),
      column.display({
        id: "actions",
        header: () => <span className="sr-only">Actions</span>,
        size: 64,
        meta: { align: "right" },
        cell: (cell) => (
          <AccountActions
            account={cell.row.original}
            canEdit={canEdit}
            onEdit={openForm}
            onStatusChange={openStatusChange}
          />
        ),
      }),
    ],
    [showInactive, canEdit, openForm, openStatusChange],
  );

  const emptyMessage = deferredSearch.trim()
    ? `No accounts match "${deferredSearch.trim()}".`
    : type !== "all" && data?.length
      ? `There are no ${showInactive ? "" : "active "}${ACCOUNT_TYPE_LABELS[type]} accounts.`
      : data?.length
        ? "There are no active accounts."
        : "The chart of accounts is empty.";

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex items-center gap-4">
        <div className="relative w-80">
          <SearchIcon
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            placeholder="Search code or name"
            aria-label="Search accounts"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="pl-8"
          />
        </div>
        <Select value={type} onValueChange={(value) => setType(value as AccountType | "all")}>
          <SelectTrigger aria-label="Account type" className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All types</SelectItem>
            {AccountTypeSchema.options.map((option) => (
              <SelectItem key={option} value={option}>
                {ACCOUNT_TYPE_LABELS[option]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Field orientation="horizontal" className="w-auto">
          <Checkbox
            id={inactiveId}
            checked={showInactive}
            onCheckedChange={(checked) => setShowInactive(checked === true)}
          />
          <FieldLabel htmlFor={inactiveId} className="font-normal">
            Show inactive
          </FieldLabel>
        </Field>
        <div className="ml-auto flex items-center gap-4">
          {data && (
            <p className="text-muted-foreground text-sm tabular-nums">
              {accounts.length === 1 ? "1 account" : `${accounts.length} accounts`}
            </p>
          )}
          {canEdit && (
            <>
              <Button variant="outline" onClick={() => setImportOpen(true)}>
                <UploadIcon />
                Import
              </Button>
              <Button onClick={() => openForm(null)}>
                <PlusIcon />
                Add account
              </Button>
            </>
          )}
        </div>
      </div>

      {isError && !data ? (
        <SettingsLoadError error={error} onRetry={() => refetch()} />
      ) : (
        <DataGrid
          label="Chart of accounts"
          columns={columns}
          data={accounts}
          getRowId={accountId}
          groupBy={accountGroup}
          virtualize
          isLoading={loading}
          emptyMessage={emptyMessage}
          className="min-h-0 flex-1"
        />
      )}

      {canEdit && (
        <>
          <AccountFormDialog
            open={formOpen}
            onOpenChange={setFormOpen}
            account={editing}
            onSave={save}
          />
          <PasswordConfirmDialog
            open={statusOpen}
            onOpenChange={setStatusOpen}
            {...statusChangeText(statusChange?.change ?? "deactivate", statusChange?.account)}
            onConfirm={changeStatus}
          />
          <ImportDialog
            open={importOpen}
            onOpenChange={setImportOpen}
            onImport={async (accounts, password) => {
              const result = await api.chartOfAccounts.import({ accounts, password });
              await reload();
              return result;
            }}
          />
        </>
      )}
    </div>
  );
}

function statusChangeText(change: StatusChange, account: ChartOfAccounts | undefined) {
  const name = (
    <span className="font-medium text-foreground">
      <span className="tabular-nums">{account?.accountCode}</span> {account?.accountName}
    </span>
  );
  return change === "deactivate"
    ? {
        title: "Deactivate account",
        description: <>{name} won't be offered for new JEV entries. JEVs that use it keep it.</>,
        confirmLabel: "Deactivate",
        destructive: true,
      }
    : {
        title: "Reactivate account",
        description: <>{name} can be picked in JEVs again.</>,
        confirmLabel: "Reactivate",
      };
}

interface AccountActionsProps {
  account: ChartOfAccounts;
  /** Administrators also edit, deactivate and reactivate. */
  canEdit: boolean;
  onEdit: (account: ChartOfAccounts) => void;
  onStatusChange: (change: StatusChange, account: ChartOfAccounts) => void;
}

/** Anyone can view the ledger. An inactive account can only be reactivated; it has to be active to edit. */
function AccountActions({ account, canEdit, onEdit, onStatusChange }: AccountActionsProps) {
  const inactive = isInactive(account);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${account.accountCode}`}>
          <EllipsisIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <ViewLedgerItem accountId={account.id} />
        {canEdit && <DropdownMenuSeparator />}
        {!canEdit ? null : inactive ? (
          <DropdownMenuItem onSelect={() => onStatusChange("reactivate", account)}>
            Reactivate
          </DropdownMenuItem>
        ) : (
          <>
            <DropdownMenuItem onSelect={() => onEdit(account)}>Edit</DropdownMenuItem>
            <DropdownMenuItem
              variant="destructive"
              onSelect={() => onStatusChange("deactivate", account)}
            >
              Deactivate
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Opens the account's ledger in the year last viewed there. Mounted only while the menu is open. */
function ViewLedgerItem({ accountId }: { accountId: string }) {
  const { year } = useRememberedGeneralLedgerSearch();
  return (
    <DropdownMenuItem asChild>
      <Link to="/general-ledger" search={{ accountId, year }}>
        View ledger
      </Link>
    </DropdownMenuItem>
  );
}

function AccountStatus({ inactive }: { inactive: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        aria-hidden
        className={cn("size-1.5 rounded-full", inactive ? "bg-muted-foreground" : "bg-emerald-500")}
      />
      {inactive ? "Inactive" : "Active"}
    </span>
  );
}
