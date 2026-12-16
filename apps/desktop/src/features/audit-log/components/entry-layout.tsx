import { Link } from "@tanstack/react-router";
import { ArrowLeftIcon } from "lucide-react";
import type { ReactNode } from "react";
import { PageToolbar } from "@/components/layout/page-toolbar";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  SettingsLoadError,
  SettingsPlaceholder,
} from "@/features/settings/components/settings-section";
import { cn } from "@/lib/utils";
import { useRememberedAuditLogSearch } from "../audit-log-search";

function BackToAuditLogButton() {
  const search = useRememberedAuditLogSearch();

  return (
    <Button variant="outline" size="sm" asChild>
      <Link to="/audit-logs" search={search}>
        <ArrowLeftIcon />
        Back to audit log
      </Link>
    </Button>
  );
}

/** The toolbar, who did it and when, then the document. */
export function EntryLayout({
  actions,
  summary,
  children,
}: {
  actions?: ReactNode;
  summary: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      <PageToolbar actions={actions}>
        <BackToAuditLogButton />
      </PageToolbar>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground text-xs">
        {summary}
      </div>
      {children}
    </>
  );
}

/** The toolbar, then the load error or the skeleton. */
export function EntryLoading({
  error,
  onRetry,
  skeleton,
}: {
  error: unknown;
  onRetry: () => void;
  skeleton: ReactNode;
}) {
  return (
    <>
      <PageToolbar>
        <BackToAuditLogButton />
      </PageToolbar>
      {error ? <SettingsLoadError error={error} onRetry={onRetry} /> : skeleton}
    </>
  );
}

/** For a link that isn't an entry this app knows. */
export function UnknownEntry() {
  return (
    <>
      <PageToolbar>
        <BackToAuditLogButton />
      </PageToolbar>
      <SettingsPlaceholder>This audit log entry can't be shown.</SettingsPlaceholder>
    </>
  );
}

export type Side = "before" | "after";

// Selected side in the theme colour, like the theme picker.
const TOGGLE_ITEM = "px-4 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground";

/** Switches an update between its old and new version. */
export function VersionToggle({
  side,
  onSideChange,
}: {
  side: Side;
  onSideChange: (side: Side) => void;
}) {
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      aria-label="Version"
      value={side}
      onValueChange={(value) => {
        if (value) onSideChange(value as Side);
      }}
    >
      <ToggleGroupItem value="before" className={TOGGLE_ITEM}>
        Before
      </ToggleGroupItem>
      <ToggleGroupItem value="after" className={TOGGLE_ITEM}>
        After
      </ToggleGroupItem>
    </ToggleGroup>
  );
}

export function ChangedFieldLegend() {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden className="size-3 rounded-sm bg-amber-400/25 ring-1 ring-amber-500/40" />
      Changed field
    </span>
  );
}

export function ChangedRowLegend({ tone }: { tone: "added" | "removed" }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        aria-hidden
        className={cn(
          "size-3 rounded-sm",
          tone === "added" ? "bg-emerald-500/25" : "bg-destructive/25",
        )}
      />
      {tone === "added" ? "Added row" : "Removed row"}
    </span>
  );
}
