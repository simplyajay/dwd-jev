import {
  type ColumnDef,
  columnSizingFeature,
  createColumnHelper,
  flexRender,
  type RowData,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Loader2Icon } from "lucide-react";
import {
  type KeyboardEvent,
  type MouseEvent,
  memo,
  type ReactNode,
  type SyntheticEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { TruncatedText } from "@/components/truncated-text";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

// `size` is px at 16px text; the grid uses it as rem so columns scale with Windows text size.

export interface DataGridColumnMeta {
  /** Shares the leftover width by this weight (true = 1); `size` is its minimum. */
  grow?: boolean | number;
  /** Lets a fixed column shrink to this, only after the grow columns reach their minimum. */
  minSize?: number;
  align?: "left" | "right";
}

const features = tableFeatures({
  columnSizingFeature,
  columnMeta: {} as DataGridColumnMeta,
});

// biome-ignore lint/suspicious/noExplicitAny: a column list mixes cell value types
export type DataGridColumn<TData extends RowData> = ColumnDef<typeof features, TData, any>;

export function createDataGridColumnHelper<TData extends RowData>() {
  return createColumnHelper<typeof features, TData>();
}

interface DataGridProps<TData extends RowData> {
  columns: DataGridColumn<TData>[];
  data: TData[];
  getRowId: (row: TData) => string;
  /** Accessible name for the grid. */
  label: string;
  isLoading?: boolean;
  /** What the body shows while loading: placeholder rows, or one spinner filling it. */
  loadingIndicator?: "skeleton" | "spinner";
  emptyMessage?: ReactNode;
  /** Makes rows clickable, and focusable for Enter or Space. */
  onRowClick?: (row: TData) => void;
  /** Puts a heading row before each run of rows with the same group; `data` must be in group order. */
  groupBy?: (row: TData) => string;
  /** Creates only the rows in view; for long unpaginated lists. */
  virtualize?: boolean;
  className?: string;
}

const SKELETON_ROWS = 8;
const CELL = "flex min-w-0 items-center px-4";
const CONTROLS = "a, button, input, select, textarea";
// Set from a ResizeObserver, so resizing doesn't redraw the rows.
const VIEWPORT_WIDTH = { width: "var(--data-grid-viewport, 100%)" };

// Heights in rem, plus each one's 1px bottom border: header h-10, row h-11, group heading h-9.
const HEADER_REM = 2.5;
const ROW_REM = 2.75;
const GROUP_REM = 2.25;

const rootFontPx = () =>
  Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;

/** False for events from a control in the row or a portal it opened (portals bubble in React). */
function isRowEvent(event: SyntheticEvent<HTMLElement>): boolean {
  const target = event.target as Element;
  return event.currentTarget.contains(target) && !target.closest(CONTROLS);
}

/**
 * Div + CSS grid table: rows share one column template, so the empty state can span them all.
 * Memoized: keep `getRowId`, `groupBy` and `onRowClick` stable, or it redraws with its parent.
 */
export const DataGrid = memo(DataGridImpl) as typeof DataGridImpl;

function DataGridImpl<TData extends RowData>({
  columns,
  data,
  getRowId,
  label,
  isLoading = false,
  loadingIndicator = "skeleton",
  emptyMessage = "No data",
  onRowClick,
  groupBy,
  virtualize = false,
  className,
}: DataGridProps<TData>) {
  const table = useTable({ features, columns, data, getRowId });
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() =>
      element.style.setProperty("--data-grid-viewport", `${element.clientWidth}px`),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const headers = table.getHeaderGroups().flatMap((group) => group.headers);
  const rows = table.getRowModel().rows;
  // Rows in order, with a heading before each row that starts a group.
  const items = useMemo(() => {
    const list: ({ group: string } | { row: (typeof rows)[number] })[] = [];
    let previousGroup: string | undefined;
    for (const row of rows) {
      const group = groupBy?.(row.original);
      if (group !== undefined && group !== previousGroup) list.push({ group });
      list.push({ row });
      previousGroup = group;
    }
    return list;
  }, [rows, groupBy]);

  const [fontPx] = useState(rootFontPx);
  const scrollMargin = HEADER_REM * fontPx + 1;
  const virtualizer = useVirtualizer({
    enabled: virtualize,
    count: items.length,
    getScrollElement: () => scrollRef.current,
    // Keyed by item, so sizes are recomputed when filtering moves the headings.
    getItemKey: useCallback(
      (index: number) => {
        const item = items[index];
        return !item ? index : "group" in item ? `group:${item.group}` : item.row.id;
      },
      [items],
    ),
    estimateSize: useCallback(
      (index: number) => {
        const item = items[index];
        return (item && "group" in item ? GROUP_REM : ROW_REM) * fontPx + 1;
      },
      [items, fontPx],
    ),
    scrollMargin,
    overscan: 10,
  });
  const virtualItems = virtualize ? virtualizer.getVirtualItems() : null;
  const shownIndexes = virtualItems
    ? virtualItems.map((item) => item.index)
    : items.map((_, index) => index);
  // Spacers stand in for the rows that aren't created.
  const firstShown = virtualItems?.[0];
  const lastShown = virtualItems?.at(-1);
  const spaceAbove = firstShown ? firstShown.start - scrollMargin : 0;
  const spaceBelow = lastShown ? virtualizer.getTotalSize() - (lastShown.end - scrollMargin) : 0;

  const rem = (size: number) => `${size / 16}rem`;
  const gridTemplateColumns = headers
    .map((header) => {
      const size = rem(header.getSize());
      const meta = header.column.columnDef.meta;
      if (meta?.grow) return `minmax(${size}, ${meta.grow === true ? 1 : meta.grow}fr)`;
      return meta?.minSize === undefined ? size : `minmax(${rem(meta.minSize)}, ${size})`;
    })
    .join(" ");
  // Scrolls sideways only when even the minimums don't fit.
  const minWidth = rem(
    headers.reduce(
      (total, header) => total + (header.column.columnDef.meta?.minSize ?? header.getSize()),
      0,
    ),
  );
  const alignClass = (meta: DataGridColumnMeta | undefined) =>
    meta?.align === "right" && "justify-end text-right";

  // One cell across all columns, pinned to the visible width so its content stays centred.
  const spanningRow = (content: ReactNode) => (
    <div role="row" className="flex flex-1">
      <div
        role="cell"
        aria-colspan={headers.length}
        className="sticky left-0 flex min-h-40 items-center justify-center p-6 text-center text-muted-foreground text-sm"
        style={VIEWPORT_WIDTH}
      >
        {content}
      </div>
    </div>
  );

  return (
    <div
      ref={scrollRef}
      role="table"
      aria-label={label}
      aria-busy={isLoading}
      aria-rowcount={isLoading ? undefined : items.length + 1}
      className={cn("overflow-auto rounded-xl border bg-card", className)}
    >
      <div className="flex min-h-full flex-col" style={{ minWidth }}>
        <div role="rowgroup" className="sticky top-0 z-10 border-b bg-card">
          <div role="row" aria-rowindex={1} className="grid" style={{ gridTemplateColumns }}>
            {headers.map((header) => (
              <div
                key={header.id}
                role="columnheader"
                className={cn(
                  CELL,
                  "h-10 font-medium text-table-header text-xs uppercase tracking-wide",
                  alignClass(header.column.columnDef.meta),
                )}
              >
                {typeof header.column.columnDef.header === "string" ? (
                  <TruncatedText text={header.column.columnDef.header} />
                ) : (
                  <span className="truncate">
                    {flexRender(header.column.columnDef.header, header.getContext())}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>

        <div role="rowgroup" className="flex flex-1 flex-col">
          {isLoading && loadingIndicator === "spinner"
            ? spanningRow(
                <Loader2Icon
                  role="status"
                  aria-label={`Loading ${label.toLowerCase()}`}
                  className="size-8 animate-spin"
                />,
              )
            : isLoading
              ? Array.from({ length: SKELETON_ROWS }, (_, index) => (
                  <div
                    // biome-ignore lint/suspicious/noArrayIndexKey: static placeholder rows
                    key={index}
                    role="row"
                    className="grid border-table-divider border-b last:border-b-0"
                    style={{ gridTemplateColumns }}
                  >
                    {headers.map((header) => (
                      <div key={header.id} role="cell" className={cn(CELL, "h-11")}>
                        <Skeleton className="h-4 w-2/3" />
                      </div>
                    ))}
                  </div>
                ))
              : rows.length === 0
                ? spanningRow(emptyMessage)
                : [
                    spaceAbove > 0 && (
                      <div
                        key="space-above"
                        aria-hidden
                        className="shrink-0"
                        style={{ height: spaceAbove }}
                      />
                    ),
                    ...shownIndexes.map((index) => {
                      const item = items[index];
                      if (!item) return null;
                      // Counts the header row, and every row rather than only those created.
                      const rowIndex = index + 2;
                      if ("group" in item) {
                        return (
                          <div
                            key={`group:${item.group}`}
                            role="row"
                            aria-rowindex={rowIndex}
                            className="flex border-table-divider border-b bg-muted/50"
                          >
                            {/* Pinned to the visible width, like the empty state. */}
                            <div
                              role="rowheader"
                              aria-colspan={headers.length}
                              className="sticky left-0 flex h-9 items-center px-4 font-medium text-table-header text-xs uppercase tracking-wide"
                              style={VIEWPORT_WIDTH}
                            >
                              {item.group}
                            </div>
                          </div>
                        );
                      }
                      const { row } = item;
                      return (
                        <div
                          key={row.id}
                          role="row"
                          aria-rowindex={rowIndex}
                          className={cn(
                            "grid border-table-divider border-b hover:bg-muted/50",
                            index === items.length - 1 && "border-b-0",
                            // Off-screen rows skip layout and paint until scrolled to.
                            !virtualize &&
                              "[contain-intrinsic-size:auto_2.75rem] [content-visibility:auto]",
                            onRowClick &&
                              "cursor-pointer outline-none focus-visible:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-inset",
                          )}
                          style={{ gridTemplateColumns }}
                          {...(onRowClick && {
                            tabIndex: 0,
                            onClick: (event: MouseEvent<HTMLDivElement>) => {
                              if (isRowEvent(event)) onRowClick(row.original);
                            },
                            onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => {
                              if (!isRowEvent(event)) return;
                              if (event.key !== "Enter" && event.key !== " ") return;
                              event.preventDefault(); // Space would scroll the grid
                              onRowClick(row.original);
                            },
                          })}
                        >
                          {row.getAllCells().map((cell) => (
                            <div
                              key={cell.id}
                              role="cell"
                              className={cn(
                                CELL,
                                "h-11 text-sm",
                                alignClass(cell.column.columnDef.meta),
                              )}
                            >
                              <span className="truncate">
                                {flexRender(cell.column.columnDef.cell, cell.getContext())}
                              </span>
                            </div>
                          ))}
                        </div>
                      );
                    }),
                    spaceBelow > 0 && (
                      <div
                        key="space-below"
                        aria-hidden
                        className="shrink-0"
                        style={{ height: spaceBelow }}
                      />
                    ),
                  ]}
        </div>
      </div>
    </div>
  );
}
