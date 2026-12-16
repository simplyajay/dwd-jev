import type { UserSummary } from "@dwd-jev/shared";
import { useQuery } from "@tanstack/react-query";
import { SearchIcon } from "lucide-react";
import { useCallback, useMemo } from "react";
import {
  createDataGridColumnHelper,
  DataGrid,
  type DataGridColumn,
} from "@/components/data-grid/data-grid";
import { TruncatedText } from "@/components/truncated-text";
import { Input } from "@/components/ui/input";
import { useCurrentUser } from "@/features/auth/auth-context";
import { SettingsLoadError } from "@/features/settings/components/settings-section";
import { isAdmin } from "@/features/settings/settings-tabs";
import { userQueries } from "../api/user-queries";
import { StatusBadge } from "./status-badge";

const column = createDataGridColumnHelper<UserSummary>();
const memberId = (member: UserSummary) => member.id;

/** The member list, in the order the backend returns it. */
export function Members({ onOpen }: { onOpen: (id: string) => void }) {
  const currentUser = useCurrentUser();
  const showStatus = isAdmin(currentUser); // non-admins only ever get active members
  const { data: members, isPending, isError, error, refetch } = useQuery(userQueries.list());

  const openMember = useCallback((member: UserSummary) => onOpen(member.id), [onOpen]);

  const columns = useMemo(() => {
    const list: DataGridColumn<UserSummary>[] = [
      column.accessor("fullName", {
        header: "Name",
        size: 112,
        meta: { grow: true },
        cell: (cell) => (
          // "(you)" stays visible; only the name is cut off.
          <span className="flex min-w-0">
            <TruncatedText text={cell.getValue()} />
            {cell.row.original.id === currentUser.id && (
              <span className="shrink-0 whitespace-pre text-muted-foreground"> (you)</span>
            )}
          </span>
        ),
      }),
      column.accessor("position", {
        header: "Position",
        size: 112,
        meta: { grow: true },
        cell: (cell) => <TruncatedText text={cell.getValue()} />,
      }),
    ];
    if (showStatus) {
      list.push(
        column.accessor("status", {
          header: "Status",
          size: 112,
          cell: (cell) => <StatusBadge status={cell.getValue()} />,
        }),
      );
    }
    return list;
  }, [currentUser.id, showStatus]);

  return (
    <div className="space-y-3">
      {/* Not wired: search will be a backend feature. */}
      <div className="relative">
        <SearchIcon
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          placeholder="Search members"
          aria-label="Search members"
          disabled
          className="pl-8"
        />
      </div>

      {isError ? (
        <SettingsLoadError error={error} onRetry={() => refetch()} />
      ) : (
        <DataGrid
          label="Members"
          columns={columns}
          data={members ?? []}
          getRowId={memberId}
          isLoading={isPending}
          emptyMessage="No members yet."
          onRowClick={openMember}
        />
      )}
    </div>
  );
}
