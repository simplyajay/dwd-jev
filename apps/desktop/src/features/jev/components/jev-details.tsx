import {
  type AccountingEntry,
  CKDJ_MODE_LABELS,
  type EntryType,
  type JevSnapshot,
} from "@dwd-jev/shared";
import { CornerDownRightIcon } from "lucide-react";
import { Fragment } from "react";
import { DetailItem, Marked } from "@/components/detail-item";
import { formatDateOnly } from "@/lib/dates";
import { formatCents } from "@/lib/money";
import { cn } from "@/lib/utils";
import { journalFieldsOf, REFERENCE_FIELDS } from "../form/jev-form-values";
import {
  ACCOUNT_GRID,
  ROW_DIVIDERS,
  SUPPORTING_DOCUMENT_GRID,
  TABLE_HEADING,
} from "../form/row-styles";
import { DOCUMENT_LABELS, JOURNAL_LABELS } from "../labels";
import { JevSection } from "./jev-section";

/** What a revision changed, as `diffJev` paths. */
export interface JevHighlights {
  /** Changed fields, e.g. "jevNumber" or "accountingEntries[0].amount". */
  changed: ReadonlySet<string>;
  /** Whole rows, e.g. "accountingEntries[1]", that are new or gone. */
  rows: ReadonlySet<string>;
  rowTone: "added" | "removed";
}

const SIDES: readonly EntryType[] = ["debit", "credit"];
const EMPTY = "—";

const ROW_TONES = {
  added: "rounded-md bg-emerald-500/10",
  removed: "rounded-md bg-destructive/10 line-through decoration-destructive/60",
} as const;
const ROW_TONE_LABELS = { added: " (added)", removed: " (removed)" } as const;

type RowTone = JevHighlights["rowTone"];

interface Marks {
  changed: (path: string) => boolean;
  rowTone: (path: string) => RowTone | undefined;
}

/** Path lookups in the highlights; none means nothing is marked. */
function marksFor(highlights: JevHighlights | undefined): Marks {
  return {
    changed: (path) => !!highlights?.changed.has(path),
    rowTone: (path) => (highlights?.rows.has(path) ? highlights.rowTone : undefined),
  };
}

interface JevDetailsProps {
  jev: JevSnapshot;
  highlights?: JevHighlights;
}

/** A JEV, read-only, laid out like the form. */
export function JevDetails({ jev, highlights }: JevDetailsProps) {
  const marks = marksFor(highlights);

  return (
    <div className="min-w-0 space-y-6">
      <VoucherSection jev={jev} marks={marks} />
      <AccountsSection entries={jev.accountingEntries ?? []} marks={marks} />
      <SupportingDocumentsSection jev={jev} marks={marks} />
    </div>
  );
}

function RowToneLabel({ tone }: { tone: RowTone | undefined }) {
  return tone ? <span className="sr-only">{ROW_TONE_LABELS[tone]}</span> : null;
}

const dateOrEmpty = (value: string | null) => (value ? formatDateOnly(value) : EMPTY);

function VoucherSection({ jev, marks }: { jev: JevSnapshot; marks: Marks }) {
  const fields = journalFieldsOf(jev.journalType, jev.ckdjMode);
  const references = REFERENCE_FIELDS.filter((pair) => fields.includes(pair.number));
  const hasPayee = fields.includes("payeeName");

  return (
    <JevSection title="Voucher">
      <div className="grid grid-cols-3 gap-4">
        <DetailItem label="Journal" changed={marks.changed("journalType")}>
          {JOURNAL_LABELS[jev.journalType]}
        </DetailItem>
        <DetailItem label="JEV No." changed={marks.changed("jevNumber")} className="tabular-nums">
          {jev.jevNumber}
        </DetailItem>
        <DetailItem label="JEV date" changed={marks.changed("jevDate")}>
          {formatDateOnly(jev.jevDate)}
        </DetailItem>
      </div>

      {jev.journalType === "ckdj" && (
        <div className="grid grid-cols-4 gap-4">
          <DetailItem label="Mode of payment" changed={marks.changed("ckdjMode")}>
            {CKDJ_MODE_LABELS[jev.ckdjMode ?? "check"]}
          </DetailItem>
        </div>
      )}

      {references.length > 0 && (
        <div className="grid grid-cols-4 gap-4">
          {references.map((pair) => (
            <Fragment key={pair.label}>
              <DetailItem
                label={`${pair.label} No.`}
                changed={marks.changed(pair.number)}
                className="tabular-nums"
              >
                {jev[pair.number] || EMPTY}
              </DetailItem>
              <DetailItem label={`${pair.label} date`} changed={marks.changed(pair.date)}>
                {dateOrEmpty(jev[pair.date])}
              </DetailItem>
            </Fragment>
          ))}
        </div>
      )}

      <div className="grid grid-cols-3 gap-4">
        <DetailItem
          label="Description"
          changed={marks.changed("description")}
          className={cn("whitespace-pre-wrap", hasPayee ? "col-span-2" : "col-span-3")}
        >
          {jev.description}
        </DetailItem>
        {hasPayee && (
          <div className="flex min-w-0 flex-col gap-4">
            <DetailItem label="Payee" changed={marks.changed("payeeName")}>
              {jev.payeeName || EMPTY}
            </DetailItem>
            {jev.journalType === "gj" && (
              <DetailItem label="Beginning balance" changed={marks.changed("isBeginningBalance")}>
                {jev.isBeginningBalance ? "Yes" : "No"}
              </DetailItem>
            )}
          </div>
        )}
      </div>
    </JevSection>
  );
}

function AccountsSection({ entries, marks }: { entries: AccountingEntry[]; marks: Marks }) {
  const totals = { debit: 0n, credit: 0n };
  for (const entry of entries) totals[entry.entryType] += entry.amount;
  const balanced = totals.debit === totals.credit;

  return (
    <JevSection title="Accounts and explanation">
      <div>
        <div className={cn(ACCOUNT_GRID, TABLE_HEADING)}>
          <span>Account code</span>
          <span>Account name</span>
          <span className="pr-2.5 text-right">Debit</span>
          <span className="pr-2.5 text-right">Credit</span>
        </div>

        <div className={ROW_DIVIDERS}>
          {entries.map((entry, index) => (
            <AccountRow
              key={entry.id}
              entry={entry}
              path={`accountingEntries[${index}]`}
              marks={marks}
            />
          ))}
        </div>

        <div
          className={cn(ACCOUNT_GRID, "mt-2 items-center border-t px-1 pt-3 font-medium text-sm")}
        >
          <span className="col-span-2">Total</span>
          {SIDES.map((side) => (
            <span
              key={side}
              data-testid={`total-${side}`}
              className={cn("pr-2.5 text-right tabular-nums", !balanced && "text-destructive")}
            >
              {formatCents(totals[side])}
            </span>
          ))}
        </div>
      </div>
    </JevSection>
  );
}

function AccountRow({
  entry,
  path,
  marks,
}: {
  entry: AccountingEntry;
  path: string;
  marks: Marks;
}) {
  const tone = marks.rowTone(path);

  return (
    <div className={cn("px-1 py-2 text-sm", tone && ROW_TONES[tone])}>
      <div className={ACCOUNT_GRID}>
        <span className="min-w-0 wrap-break-word tabular-nums">
          <Marked changed={marks.changed(`${path}.accountCode`)}>{entry.accountCode}</Marked>
          <RowToneLabel tone={tone} />
        </span>
        <span className="min-w-0 wrap-break-word">
          <Marked changed={marks.changed(`${path}.accountName`)}>{entry.accountName}</Marked>
        </span>
        {SIDES.map((side) => (
          <span key={side} className="pr-2.5 text-right tabular-nums">
            {side === entry.entryType && (
              <Marked changed={marks.changed(`${path}.amount`)}>{formatCents(entry.amount)}</Marked>
            )}
          </span>
        ))}
      </div>

      {entry.explanations.map((explanation, index) => {
        const explanationPath = `${path}.explanations[${index}]`;
        const explanationTone = marks.rowTone(explanationPath);
        return (
          <div
            key={explanation.id}
            className={cn(
              ACCOUNT_GRID,
              "mt-1 py-0.5 text-[0.8125rem] text-muted-foreground",
              explanationTone && ROW_TONES[explanationTone],
            )}
          >
            <span />
            <div className="flex min-w-0 items-start gap-2">
              <CornerDownRightIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
              <div className="grid min-w-0 flex-1 grid-cols-2 gap-2">
                <span className="min-w-0 wrap-break-word tabular-nums">
                  <Marked changed={marks.changed(`${explanationPath}.reference`)}>
                    {explanation.reference}
                  </Marked>
                  <RowToneLabel tone={explanationTone} />
                </span>
                <span className="min-w-0 wrap-break-word">
                  <Marked changed={marks.changed(`${explanationPath}.description`)}>
                    {explanation.description}
                  </Marked>
                </span>
              </div>
            </div>
            {SIDES.map((side) => (
              <span key={side} className="pr-2.5 text-right tabular-nums">
                {side === entry.entryType && (
                  <Marked changed={marks.changed(`${explanationPath}.amount`)}>
                    {formatCents(explanation.amount)}
                  </Marked>
                )}
              </span>
            ))}
          </div>
        );
      })}
    </div>
  );
}

function SupportingDocumentsSection({ jev, marks }: { jev: JevSnapshot; marks: Marks }) {
  const documents = jev.supportingDocuments ?? [];

  return (
    <JevSection title="Supporting documents">
      {documents.length === 0 ? (
        <p className="text-muted-foreground text-sm">No supporting documents.</p>
      ) : (
        <div>
          <div className={cn(SUPPORTING_DOCUMENT_GRID, TABLE_HEADING)}>
            <span>Document no.</span>
            <span>Type</span>
            <span>Date</span>
          </div>
          <div className={ROW_DIVIDERS}>
            {documents.map((document, index) => {
              const path = `supportingDocuments[${index}]`;
              const tone = marks.rowTone(path);
              return (
                <div
                  key={document.id}
                  className={cn(
                    SUPPORTING_DOCUMENT_GRID,
                    "px-1 py-2 text-sm",
                    tone && ROW_TONES[tone],
                  )}
                >
                  <span className="min-w-0 wrap-break-word tabular-nums">
                    <Marked changed={marks.changed(`${path}.documentNumber`)}>
                      {document.documentNumber}
                    </Marked>
                    <RowToneLabel tone={tone} />
                  </span>
                  <span className="min-w-0">
                    <Marked changed={marks.changed(`${path}.documentCode`)}>
                      {DOCUMENT_LABELS[document.documentCode]}
                    </Marked>
                  </span>
                  <span>
                    <Marked changed={marks.changed(`${path}.documentDate`)}>
                      {formatDateOnly(document.documentDate)}
                    </Marked>
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </JevSection>
  );
}
