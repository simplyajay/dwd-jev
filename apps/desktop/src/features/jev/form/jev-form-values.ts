import {
  type CkdjMode,
  CreateJevInputSchema,
  type DocumentCode,
  type EntryType,
  type Jev,
  type JournalType,
} from "@dwd-jev/shared";
import { zodResolver } from "@hookform/resolvers/zod";
import type { FieldPath, Resolver } from "react-hook-form";
import { ApiError, type JevBody } from "@/lib/api";
import { centsToPesos } from "@/lib/money";

// The form keeps every field flat and as typed: dates as "YYYY-MM-DD" (or ""),
// amounts in pesos. The shared schema checks it; the body is built from these raw values.

export const MIN_ACCOUNT_ROWS = 2;

export type JournalField =
  | "dvNumber"
  | "dvDate"
  | "adaNumber"
  | "adaDate"
  | "checkNumber"
  | "checkDate"
  | "payeeName";

const JOURNAL_FIELDS: Record<Exclude<JournalType, "ckdj">, readonly JournalField[]> = {
  cdj: ["dvNumber", "dvDate", "adaNumber", "adaDate", "payeeName"],
  crj: [],
  msij: [],
  gj: ["payeeName"],
};

const CKDJ_FIELDS: Record<CkdjMode, readonly JournalField[]> = {
  check: ["dvNumber", "dvDate", "checkNumber", "checkDate", "payeeName"],
  cash: ["dvNumber", "dvDate", "adaNumber", "adaDate", "payeeName"],
};

/**
 * A journal's own header fields; a CkDJ's depend on its mode. Fields not listed are hidden and
 * not sent.
 */
export const journalFieldsOf = (
  journalType: JournalType,
  ckdjMode: CkdjMode | null,
): readonly JournalField[] =>
  journalType === "ckdj" ? CKDJ_FIELDS[ckdjMode ?? "check"] : JOURNAL_FIELDS[journalType];

/** The DV/ADA/Check number-and-date pairs, as they appear for each journal. */
export const REFERENCE_FIELDS = [
  { number: "dvNumber", date: "dvDate", label: "DV" },
  { number: "adaNumber", date: "adaDate", label: "ADA" },
  { number: "checkNumber", date: "checkDate", label: "Check" },
] as const;

/** Supporting document types each journal accepts; the first is a new row's default. */
export const ALLOWED_DOCUMENT_CODES: Record<JournalType, readonly DocumentCode[]> = {
  ckdj: ["po", "bur", "or", "inv", "ar"],
  cdj: ["bur"],
  crj: ["rcd"],
  msij: ["ris"],
  gj: ["lr"],
};

export interface ExplanationRow {
  reference: string;
  description: string;
  amount: number | undefined;
}

export interface AccountRow {
  /** Set by picking from the chart; the code and name are only shown. */
  chartOfAccountsId: string;
  accountCode: string;
  accountName: string;
  /** Null until an amount is typed in the Debit or Credit column. */
  entryType: EntryType | null;
  amount: number | undefined;
  explanations: ExplanationRow[];
}

export interface SupportingDocumentRow {
  documentCode: DocumentCode;
  documentNumber: string;
  documentDate: string;
}

export interface JevFormValues extends Record<JournalField, string> {
  journalType: JournalType | "";
  jevNumber: string;
  jevDate: string;
  description: string;
  /** General Journal only; switching journals clears it. */
  isBeginningBalance: boolean;
  /** CkDJ only, and only sent for it; switching journals sets it back to check. */
  ckdjMode: CkdjMode;
  accountingEntries: AccountRow[];
  supportingDocuments: SupportingDocumentRow[];
}

export const newAccountRow = (): AccountRow => ({
  chartOfAccountsId: "",
  accountCode: "",
  accountName: "",
  entryType: null,
  amount: undefined,
  explanations: [],
});

export const newExplanationRow = (): ExplanationRow => ({
  reference: "",
  description: "",
  amount: undefined,
});

export const newSupportingDocumentRow = (journalType: JournalType): SupportingDocumentRow => ({
  documentCode: ALLOWED_DOCUMENT_CODES[journalType][0] ?? "lr",
  documentNumber: "",
  documentDate: "",
});

const EMPTY_JOURNAL_FIELDS: Record<JournalField, string> = {
  dvNumber: "",
  dvDate: "",
  adaNumber: "",
  adaDate: "",
  checkNumber: "",
  checkDate: "",
  payeeName: "",
};

export function emptyJevForm(): JevFormValues {
  return {
    journalType: "",
    jevNumber: "",
    jevDate: "",
    description: "",
    isBeginningBalance: false,
    ckdjMode: "check",
    ...EMPTY_JOURNAL_FIELDS,
    accountingEntries: Array.from({ length: MIN_ACCOUNT_ROWS }, newAccountRow),
    supportingDocuments: [],
  };
}

/** A saved JEV as form values, for editing. */
export function toJevFormValues(jev: Jev): JevFormValues {
  return {
    journalType: jev.journalType,
    jevNumber: jev.jevNumber,
    jevDate: jev.jevDate,
    description: jev.description,
    isBeginningBalance: jev.isBeginningBalance,
    ckdjMode: jev.ckdjMode ?? "check",
    dvNumber: jev.dvNumber ?? "",
    dvDate: jev.dvDate ?? "",
    adaNumber: jev.adaNumber ?? "",
    adaDate: jev.adaDate ?? "",
    checkNumber: jev.checkNumber ?? "",
    checkDate: jev.checkDate ?? "",
    payeeName: jev.payeeName ?? "",
    accountingEntries: (jev.accountingEntries ?? []).map((entry) => ({
      chartOfAccountsId: entry.chartOfAccountsId,
      accountCode: entry.accountCode,
      accountName: entry.accountName,
      entryType: entry.entryType,
      amount: centsToPesos(entry.amount),
      explanations: entry.explanations.map((explanation) => ({
        reference: explanation.reference,
        description: explanation.description,
        amount: centsToPesos(explanation.amount),
      })),
    })),
    supportingDocuments: (jev.supportingDocuments ?? []).map((document) => ({
      documentCode: document.documentCode,
      documentNumber: document.documentNumber,
      documentDate: document.documentDate,
    })),
  };
}

/**
 * A beginning balance's date: the date itself when it's already in January, else 1 January
 * of its year, or of this year when there's no date yet.
 */
export function beginningBalanceDate(jevDate: string, today = new Date()): string {
  if (/^\d{4}-01-\d{2}$/.test(jevDate)) return jevDate;
  const year = /^\d{4}-/.test(jevDate) ? jevDate.slice(0, 4) : String(today.getFullYear());
  return `${year}-01-01`;
}

/** Keeps the number, date, description and accounts; the journal's own fields start over. */
export function switchJournal(values: JevFormValues, journalType: JournalType): JevFormValues {
  return {
    ...values,
    ...EMPTY_JOURNAL_FIELDS,
    journalType,
    isBeginningBalance: false,
    ckdjMode: "check",
    supportingDocuments: [],
  };
}

// raw: submit gets the form values as typed, not the schema's Date-converted output.
const schemaResolver = zodResolver(CreateJevInputSchema, undefined, {
  raw: true,
}) as unknown as Resolver<JevFormValues>;

/**
 * The schema resolver, told the account list is a field array: rows have no registered field
 * until they get explanations, and without one the list's own message replaces the rows' errors
 * instead of going under `root`.
 */
export const jevFormResolver: Resolver<JevFormValues> = (values, context, options) =>
  schemaResolver(values, context, {
    ...options,
    names: [...(options.names ?? []), "accountingEntries.0" as FieldPath<JevFormValues>],
  });

/** The values the API takes for this journal; call after the resolver has passed. */
export function toJevBody(values: JevFormValues): JevBody {
  const journalType = values.journalType as JournalType;
  const journalFields = Object.fromEntries(
    journalFieldsOf(journalType, values.ckdjMode)
      .map((field) => [field, values[field]] as const)
      .filter(([, value]) => value !== ""),
  );

  return {
    journalType,
    jevNumber: values.jevNumber,
    jevDate: values.jevDate,
    description: values.description,
    // Always sent: an update without it clears the flag.
    isBeginningBalance: values.isBeginningBalance,
    ...(journalType === "ckdj" && { ckdjMode: values.ckdjMode }),
    ...journalFields,
    accountingEntries: values.accountingEntries.map(
      ({ accountCode: _code, accountName: _name, ...entry }) => entry,
    ),
    supportingDocuments: values.supportingDocuments,
  } as JevBody;
}

// Taken numbers, and a second beginning balance for the year.
const CONFLICT_FIELDS = [
  "jevNumber",
  "dvNumber",
  "adaNumber",
  "checkNumber",
  "isBeginningBalance",
] as const;

const ACCOUNT_FIELD = /^accountingEntries\.\d+\.chartOfAccountsId$/;

/** The field a rejected save is about (a conflict, or an account), to show the error there. */
export function rejectedField(error: unknown): FieldPath<JevFormValues> | undefined {
  if (!(error instanceof ApiError) || !error.field) return undefined;
  if (error.status === 409) return CONFLICT_FIELDS.find((field) => field === error.field);
  // E.g. a beginning balance not dated in January.
  if (error.field === "jevDate") return "jevDate";
  return ACCOUNT_FIELD.test(error.field) ? (error.field as FieldPath<JevFormValues>) : undefined;
}
