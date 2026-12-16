import { measureElement, useVirtualizer } from "@tanstack/react-virtual";
import { memo, type Ref, useCallback, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

interface AccountTableRow {
  key: string;
  accountCode: string;
  accountName: string;
  /** Values for `extraColumns`, in order. */
  extra: string[];
}

interface AccountTableProps {
  label: string;
  extraColumns: string[];
  rows: AccountTableRow[];
}

const HEADING =
  "border-table-divider border-b px-1 pb-1 text-left font-medium text-table-header text-xs uppercase tracking-wide";
const CELL = "wrap-break-word px-1 py-2 align-top";
const BODY = "divide-y divide-table-divider";

/** From this many rows, only the rows in view are created. */
const VIRTUALIZE_FROM = 200;
/** A one-line row: py-2 around a text-sm line, plus its 1px divider. */
const ROW_REM = 2.25;

const rootFontPx = () =>
  Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;

/**
 * A plain list of accounts, e.g. what an import added. A long list needs an ancestor marked
 * `data-scroll-area` (what scrolls it); without one, every row is created.
 */
export const AccountTable = memo(function AccountTable({
  label,
  extraColumns,
  rows,
}: AccountTableProps) {
  const virtualize = rows.length >= VIRTUALIZE_FROM;

  return (
    <table
      aria-label={label}
      aria-rowcount={virtualize ? rows.length + 1 : undefined}
      className="w-full table-fixed text-sm"
    >
      <thead>
        <tr aria-rowindex={virtualize ? 1 : undefined}>
          <th className={cn(HEADING, "w-40")}>Account code</th>
          <th className={HEADING}>Account name</th>
          {extraColumns.map((column) => (
            <th key={column} className={cn(HEADING, "w-48")}>
              {column}
            </th>
          ))}
        </tr>
      </thead>
      {virtualize ? (
        <VirtualBody rows={rows} extraColumns={extraColumns} />
      ) : (
        <tbody className={BODY}>
          {rows.map((row) => (
            <Row key={row.key} row={row} extraColumns={extraColumns} />
          ))}
        </tbody>
      )}
    </table>
  );
});

function VirtualBody({ rows, extraColumns }: Omit<AccountTableProps, "label">) {
  const bodyRef = useRef<HTMLTableSectionElement>(null);
  /** Undefined until looked for; null when there's none, so every row is created. */
  const [scrollArea, setScrollArea] = useState<HTMLElement | null>();
  const [scrollMargin, setScrollMargin] = useState(0);
  const [rowPx] = useState(() => ROW_REM * rootFontPx() + 1);

  // Finds what scrolls the table, and where its rows start in it.
  useLayoutEffect(() => {
    const body = bodyRef.current;
    const area = body?.closest<HTMLElement>("[data-scroll-area]") ?? null;
    setScrollArea(area);
    if (!body || !area) return;
    const measure = () =>
      setScrollMargin(
        body.getBoundingClientRect().top -
          area.getBoundingClientRect().top -
          area.clientTop +
          area.scrollTop,
      );
    measure();
    // Content above can change height, e.g. another table measuring its rows.
    const observer = new ResizeObserver(measure);
    for (const child of area.children) observer.observe(child);
    return () => observer.disconnect();
  }, []);

  const virtualizer = useVirtualizer({
    enabled: Boolean(scrollArea),
    count: rows.length,
    getScrollElement: () => scrollArea ?? null,
    getItemKey: useCallback((index: number) => rows[index]?.key ?? index, [rows]),
    estimateSize: useCallback(() => rowPx, [rowPx]),
    // Long names wrap, so rows are measured; a row that isn't laid out keeps the estimate.
    measureElement: (element, entry, instance) => measureElement(element, entry, instance) || rowPx,
    scrollMargin,
    overscan: 10,
  });

  if (scrollArea === null) {
    return (
      <tbody className={BODY}>
        {rows.map((row) => (
          <Row key={row.key} row={row} extraColumns={extraColumns} />
        ))}
      </tbody>
    );
  }

  const items = virtualizer.getVirtualItems();
  const first = items[0];
  const last = items.at(-1);
  const spaceAbove = first ? first.start - scrollMargin : 0;
  const spaceBelow = last ? virtualizer.getTotalSize() - (last.end - scrollMargin) : 0;
  const columns = 2 + extraColumns.length;

  return (
    <tbody ref={bodyRef} className={BODY}>
      {spaceAbove > 0 && <Spacer height={spaceAbove} columns={columns} />}
      {items.map((item) => {
        const row = rows[item.index];
        return (
          row && (
            <Row
              key={item.key}
              ref={virtualizer.measureElement}
              index={item.index}
              row={row}
              extraColumns={extraColumns}
            />
          )
        );
      })}
      {spaceBelow > 0 && <Spacer height={spaceBelow} columns={columns} />}
    </tbody>
  );
}

function Row({
  ref,
  index,
  row,
  extraColumns,
}: {
  ref?: Ref<HTMLTableRowElement>;
  /** Set when virtualized. */
  index?: number;
  row: AccountTableRow;
  extraColumns: string[];
}) {
  return (
    <tr ref={ref} data-index={index} aria-rowindex={index === undefined ? undefined : index + 2}>
      <td className={cn(CELL, "tabular-nums")}>{row.accountCode}</td>
      <td className={CELL}>{row.accountName}</td>
      {extraColumns.map((column, columnIndex) => (
        <td key={column} className={CELL}>
          {row.extra[columnIndex]}
        </td>
      ))}
    </tr>
  );
}

/** Stands in for the rows not created. */
function Spacer({ height, columns }: { height: number; columns: number }) {
  return (
    <tr aria-hidden style={{ height }}>
      <td colSpan={columns} className="p-0" />
    </tr>
  );
}
